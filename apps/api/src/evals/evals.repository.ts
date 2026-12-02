/**
 * The SQL behind the evals: which chunks count as a correct answer, and storing runs and results.
 *
 * A chunk is a CORRECT ANSWER for a target in evals.yaml when it comes from that repo and file,
 * has the target's section somewhere in its heading path (any level, case-insensitive), and
 * contains the target's text (if given). Chunks with the very same text elsewhere count too,
 * because search shows identical text only once.
 *
 * Example: { repo: Some-Important-Concepts, path: README.md, section: Key Properties }
 *   -> the chunk "Some Important Concepts > Bloom Filter > Key Properties"
 */
import { Injectable } from '@nestjs/common';
import type { EvalCaseResult, EvalModeScore, EvalTrigger, SearchMode } from '@preppilot/shared';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { chunks, evalResults, evalRuns, type EvalRunRow } from '../database/schema';
import type { EvalTargetConfig } from './evals-config';

/** A run as stored, with how many searches are done so far. */
export interface EvalRunWithProgress extends EvalRunRow {
  done: number;
}

/** What is stored when a run starts. */
export interface NewEvalRun {
  trigger: EvalTrigger;
  modes: SearchMode[];
  caseCount: number;
  casesHash: string;
  chunkCount: number;
}

/** Reads and writes eval runs, and resolves evals.yaml targets to chunk ids. */
@Injectable()
export class EvalsRepository {
  constructor(private readonly database: DatabaseService) {}

  /** Ids of every chunk that answers `target` (see the header); empty if nothing matches. */
  async relevantChunkIds(target: EvalTargetConfig): Promise<number[]> {
    const { rows } = await this.database.pool.query<{ id: number }>(
      `with matched as (
         select c.content_hash
         from chunks c
         join documents d on d.id = c.document_id
         join repos r on r.id = d.repo_id
         where r.name = $1 and d.path = $2
           and ($3::text is null or exists (
             select 1 from unnest(c.heading_path) h where lower(btrim(h)) = lower(btrim($3))))
           and ($4::text is null or strpos(lower(c.content), lower($4)) > 0)
       )
       select c.id from chunks c where c.content_hash in (select content_hash from matched)`,
      [target.repo, target.path, target.section, target.text],
    );
    return rows.map((row) => row.id);
  }

  /** How many chunks are indexed right now (stored with each run). */
  async chunkCount(): Promise<number> {
    const [row] = await this.database.db.select({ count: sql<number>`count(*)::int` }).from(chunks);
    return row?.count ?? 0;
  }

  /**
   * Marks runs left "running" by a process that stopped (e.g. the API was restarted mid-run) as
   * failed. Only called while holding the evals lock, so no run can really be running.
   */
  async failInterruptedRuns(): Promise<void> {
    await this.database.db
      .update(evalRuns)
      .set({ status: 'failed', error: 'Interrupted: the process running it stopped.' })
      .where(eq(evalRuns.status, 'running'));
  }

  /** Stores a new run in the "running" state and returns it. */
  async createRun(run: NewEvalRun): Promise<EvalRunRow> {
    const [row] = await this.database.db.insert(evalRuns).values(run).returning();
    if (!row) throw new Error('Could not create the eval run');
    return row;
  }

  /** Stores how one question did with one mode. */
  async saveResult(runId: number, result: EvalCaseResult): Promise<void> {
    await this.database.db.insert(evalResults).values({
      runId,
      caseId: result.caseId,
      question: result.question,
      mode: result.mode,
      rank: result.rank,
      expected: result.expected,
      results: result.results,
    });
  }

  /** Marks a run successful and stores its score per mode. */
  async finishRun(runId: number, scores: EvalModeScore[], durationMs: number): Promise<void> {
    await this.database.db
      .update(evalRuns)
      .set({ status: 'success', scores, durationMs, finishedAt: new Date() })
      .where(eq(evalRuns.id, runId));
  }

  /** Marks a run failed with the reason. */
  async failRun(runId: number, error: string, durationMs: number): Promise<void> {
    await this.database.db
      .update(evalRuns)
      .set({ status: 'failed', error, durationMs, finishedAt: new Date() })
      .where(eq(evalRuns.id, runId));
  }

  /** The newest runs first, each with its number of finished searches. */
  async listRuns(limit: number): Promise<EvalRunWithProgress[]> {
    return this.database.db
      .select({ ...runColumns(), done: doneCount() })
      .from(evalRuns)
      .orderBy(desc(evalRuns.startedAt), desc(evalRuns.id))
      .limit(limit);
  }

  /** One run with its number of finished searches, or null if there is none with this id. */
  async run(id: number): Promise<EvalRunWithProgress | null> {
    const [row] = await this.database.db
      .select({ ...runColumns(), done: doneCount() })
      .from(evalRuns)
      .where(eq(evalRuns.id, id));
    return row ?? null;
  }

  /** Every result of a run, in the order the questions were asked. */
  async results(runId: number): Promise<EvalCaseResult[]> {
    const rows = await this.database.db
      .select()
      .from(evalResults)
      .where(eq(evalResults.runId, runId))
      .orderBy(asc(evalResults.id));
    return rows.map((row) => ({
      caseId: row.caseId,
      question: row.question,
      mode: row.mode,
      rank: row.rank,
      expected: row.expected,
      results: row.results,
    }));
  }
}

/** Every column of eval_runs, for a select that adds `done`. */
function runColumns() {
  return {
    id: evalRuns.id,
    trigger: evalRuns.trigger,
    status: evalRuns.status,
    modes: evalRuns.modes,
    caseCount: evalRuns.caseCount,
    casesHash: evalRuns.casesHash,
    chunkCount: evalRuns.chunkCount,
    scores: evalRuns.scores,
    error: evalRuns.error,
    startedAt: evalRuns.startedAt,
    finishedAt: evalRuns.finishedAt,
    durationMs: evalRuns.durationMs,
  };
}

/**
 * Finished searches of the run in the outer query. Written with literal table names: Drizzle
 * prints an interpolated column inside a subquery without its table, which would be ambiguous.
 */
function doneCount() {
  return sql<number>`(select count(*)::int from eval_results where eval_results.run_id = eval_runs.id)`;
}
