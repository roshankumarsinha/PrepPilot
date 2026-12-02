/**
 * EVALS: measures how well search finds the right note (Phase 5).
 *
 * One run:
 *   1. read evals.yaml and turn each expected answer into the chunk ids that count as correct
 *      (a case whose file or section is gone stops the run before anything is searched)
 *   2. ask every question with each chosen mode (hybrid, vector, keyword) through the real
 *      SearchService, exactly as the Search page does, and keep the top 10 results
 *   3. rank of the first correct result -> hit@5 and MRR@10 per mode (metrics.ts)
 *
 * Every step is stored (eval_runs, eval_results) and announced live (evals.progress,
 * evals.finished), so the Evals page fills in while `pnpm evals` runs in a terminal.
 *
 * Example: pnpm evals  ->  hybrid hit@5 0.87 MRR 0.74 · vector 0.81 / 0.66 · keyword 0.61 / 0.52
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  SearchModeSchema,
  type EvalCaseResult,
  type EvalHit,
  type EvalRunDetail,
  type EvalRunSummary,
  type EvalTrigger,
  type SearchMode,
  type SearchResult,
} from '@preppilot/shared';
import { tryAdvisoryLock, type HeldLock } from '../common/advisory-lock';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { DatabaseService } from '../database/database.service';
import type { EvalRunRow } from '../database/schema';
import { EventPublisher } from '../events/event-publisher';
import { SearchService } from '../search/search.service';
import { EvalsConfigError, loadEvalsConfig, type EvalCase } from './evals-config';
import { EvalsRepository, type EvalRunWithProgress } from './evals.repository';
import { firstRelevantRank, MRR_AT, scoreMode } from './metrics';

/** Arbitrary constant naming the "evals" advisory lock across every PrepPilot process. */
export const EVALS_LOCK_KEY = 7_100_002;
/** Every search mode, compared when no modes are given. */
export const ALL_MODES: SearchMode[] = SearchModeSchema.options;

/** Thrown when another eval run is in progress (in this or another process). */
export class EvalsBusyError extends Error {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'EvalsBusyError';
  constructor() {
    super('An eval run is already in progress');
  }
}

/** Thrown when GET /evals/runs/:id asks for a run that does not exist. */
export class EvalRunNotFoundError extends Error {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'EvalRunNotFoundError';
}

/** What to run: which modes, and who asked. */
export interface EvalRequest {
  trigger: EvalTrigger;
  /** Modes to compare; all three when left out. */
  modes?: SearchMode[];
}

/** A question with the chunk ids that count as a correct answer. */
interface PreparedCase extends EvalCase {
  relevant: Set<number>;
}

/** A run that has been checked and stored, ready to ask its questions. */
interface PreparedRun {
  lock: HeldLock;
  run: EvalRunRow;
  cases: PreparedCase[];
}

/** Runs evals and reads their results (see the header). */
@Injectable()
export class EvalsService {
  /** Writes one line per finished run. */
  private readonly logger = new Logger(EvalsService.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly search: SearchService,
    private readonly repository: EvalsRepository,
    private readonly publisher: EventPublisher,
    private readonly database: DatabaseService,
  ) {}

  /**
   * Checks evals.yaml, stores the run and asks the questions in the background (the web app's
   * Run evals button). Throws EvalsBusyError or EvalsConfigError right away, before returning.
   */
  async start(request: EvalRequest): Promise<number> {
    const prepared = await this.prepare(request);
    void this.execute(prepared);
    return prepared.run.id;
  }

  /** Same as start, but waits until every question is asked (`pnpm evals`). */
  async runNow(request: EvalRequest): Promise<EvalRunDetail> {
    const prepared = await this.prepare(request);
    await this.execute(prepared);
    return this.detail(prepared.run.id);
  }

  /** The newest runs first. */
  async list(limit: number): Promise<EvalRunSummary[]> {
    return (await this.repository.listRuns(limit)).map(toSummary);
  }

  /** One run with every question's result; EvalRunNotFoundError if there is none. */
  async detail(id: number): Promise<EvalRunDetail> {
    const run = await this.repository.run(id);
    if (!run) throw new EvalRunNotFoundError(`There is no eval run ${String(id)}`);
    return { ...toSummary(run), results: await this.repository.results(id) };
  }

  /** Takes the lock, reads and checks evals.yaml, and stores the run. Releases the lock on error. */
  private async prepare(request: EvalRequest): Promise<PreparedRun> {
    const lock = await tryAdvisoryLock(this.database.pool, EVALS_LOCK_KEY);
    if (!lock) throw new EvalsBusyError();
    try {
      await this.repository.failInterruptedRuns();
      const config = await loadEvalsConfig(this.env.EVALS_CONFIG);
      const cases = await this.resolveCases(config.cases);
      const modes = [...new Set(request.modes ?? ALL_MODES)];
      const run = await this.repository.createRun({
        trigger: request.trigger,
        modes,
        caseCount: cases.length,
        casesHash: config.casesHash,
        chunkCount: await this.repository.chunkCount(),
      });
      return { lock, run, cases };
    } catch (error) {
      await lock.release();
      throw error;
    }
  }

  /**
   * Finds the correct-answer chunks of every case. Collects every problem first, so one run
   * reports all broken cases at once instead of one per try.
   */
  private async resolveCases(cases: EvalCase[]): Promise<PreparedCase[]> {
    const problems: string[] = [];
    const prepared: PreparedCase[] = [];
    for (const evalCase of cases) {
      const relevant = new Set<number>();
      for (const target of evalCase.expect) {
        const ids = await this.repository.relevantChunkIds(target);
        if (ids.length === 0) problems.push(`  ${evalCase.id}: ${describeTarget(target)}`);
        ids.forEach((id) => relevant.add(id));
      }
      prepared.push({ ...evalCase, relevant });
    }
    if (problems.length > 0) {
      throw new EvalsConfigError(
        `These expected answers in evals.yaml match no indexed note (check the path and heading, or run a sync):\n${problems.join('\n')}`,
      );
    }
    return prepared;
  }

  /** Asks every question with every mode, stores each result, then the scores. Never throws. */
  private async execute({ lock, run, cases }: PreparedRun): Promise<void> {
    const startedAt = Date.now();
    const total = cases.length * run.modes.length;
    // mode -> rank of each question so far (null = not in the top 10).
    const ranks = new Map<SearchMode, (number | null)[]>(run.modes.map((m) => [m, []]));
    let done = 0;
    try {
      for (const evalCase of cases) {
        for (const mode of run.modes) {
          const result = await this.askCase(evalCase, mode);
          await this.repository.saveResult(run.id, result);
          ranks.get(mode)?.push(result.rank);
          done += 1;
          await this.publisher.publish({ type: 'evals.progress', runId: run.id, done, total });
        }
      }
      const scores = run.modes.map((mode) => scoreMode(mode, ranks.get(mode) ?? []));
      await this.repository.finishRun(run.id, scores, Date.now() - startedAt);
      await this.publisher.publish({
        type: 'evals.finished',
        runId: run.id,
        status: 'success',
        scores,
      });
      this.logger.log(
        `Eval run ${String(run.id)}: ${scores.map((s) => `${s.mode} hit@5 ${String(s.hitAt5)} MRR ${String(s.mrr)}`).join(' · ')}`,
      );
    } catch (error) {
      const message = (error as Error).message;
      await this.repository.failRun(run.id, message, Date.now() - startedAt);
      await this.publisher.publish({
        type: 'evals.finished',
        runId: run.id,
        status: 'failed',
        scores: [],
      });
      this.logger.warn(`Eval run ${String(run.id)} failed: ${message}`);
    } finally {
      await lock.release();
    }
  }

  /** Searches one question in one mode, exactly as the Search page would, and marks correct results. */
  private async askCase(evalCase: PreparedCase, mode: SearchMode): Promise<EvalCaseResult> {
    const response = await this.search.search({
      q: evalCase.question,
      mode,
      kind: 'all',
      repos: [],
      limit: MRR_AT,
    });
    const results = response.results.map((result, index) =>
      toHit(result, index + 1, evalCase.relevant),
    );
    return {
      caseId: evalCase.id,
      question: evalCase.question,
      mode,
      rank: firstRelevantRank(results.map((r) => r.relevant)),
      expected: evalCase.expect,
      results,
    };
  }
}

/** One search result as the eval stores it. */
function toHit(result: SearchResult, rank: number, relevant: Set<number>): EvalHit {
  const label =
    result.source.type === 'note'
      ? `${result.source.repo} · ${result.source.path}`
      : (result.source.title ?? result.source.url);
  return {
    rank,
    chunkId: result.chunkId,
    label,
    headingPath: result.headingPath,
    url: result.source.url,
    relevant: relevant.has(result.chunkId),
  };
}

/** "repo/path › section (containing "text")", for error messages. */
function describeTarget(target: EvalCase['expect'][number]): string {
  const section = target.section ? ` › ${target.section}` : '';
  const text = target.text ? ` (containing "${target.text}")` : '';
  return `${target.repo}/${target.path}${section}${text}`;
}

/** Turns a stored run into the API shape (dates as ISO strings). */
function toSummary(run: EvalRunWithProgress): EvalRunSummary {
  return {
    id: run.id,
    trigger: run.trigger,
    status: run.status,
    modes: run.modes,
    caseCount: run.caseCount,
    casesHash: run.casesHash,
    chunkCount: run.chunkCount,
    done: run.done,
    total: run.caseCount * run.modes.length,
    scores: run.scores,
    error: run.error,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    durationMs: run.durationMs,
  };
}
