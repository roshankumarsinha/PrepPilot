/**
 * THE HEART OF PHASE 1: keeps the stored chunks in step with your notes on GitHub.
 *
 * What one sync does, for each repo:
 *   1. git: clone (first time) or fetch the latest commit
 *   2. decide WHAT to read:
 *        full        -> first sync, repos.yaml changed, or old commit gone: every file
 *        incremental -> only files in `git diff <last commit>..<new commit>`
 *        unchanged   -> same commit as last time: nothing to do
 *   3. for each file: cut into chunks, compare fingerprints with what is stored,
 *      embed ONLY new chunks, save
 *   4. remember the new commit and write a row in sync_runs (the logbook)
 *   5. after every repo: mark interview questions whose notes changed as out of date (Phase 4)
 *
 * Example (your Phase 1 test):
 *   you added one bullet to "Key Properties" and pushed
 *   -> incremental: 1 file changed, +1 -1 chunks, 1 embedded (the other 28 were untouched)
 *
 * Called by: `pnpm sync` (sync.main.ts), POST /sync (sync.controller.ts) and the
 * 15-minute timer (sync.scheduler.ts).
 *
 * While it runs, it announces its progress (sync.started, sync.repo.progress, ...) through
 * EventPublisher, so the Repos & Sync page can show it live.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import type { RepoRow } from '../database/schema';
import { GitClient } from '../git/git.client';
import { isSupportedFile, processDocument } from '../ingestion/parse-document';
import { createFileMatcher, type FileMatcher } from '../repos-config/file-matcher';
import { loadReposConfig, repoConfigHash } from '../repos-config/repos-config.loader';
import type { RepoConfig } from '../repos-config/repos-config.schema';
import { EventPublisher } from '../events/event-publisher';
import { DocumentIndexer } from './document-indexer';
import { IndexRepository, type RunCounts, type StoredDocument } from './index.repository';
import { SyncLock, type HeldLock } from './sync-lock';
import {
  SyncBusyError,
  UnknownRepoError,
  type RepoSyncResult,
  type SyncOptions,
} from './sync.types';

/** Which files to (re)index and which documents to delete in one repo sync. */
interface WorkList {
  mode: RepoSyncResult['mode'];
  process: string[];
  remove: string[];
}

/**
 * Keeps the index in step with the notes repos. For each repo it updates the local clone,
 * works out which files changed since the last indexed commit, and re-chunks only those,
 * embedding only chunks whose text is new.
 */
/** Minimum gap between two progress events for the same repo. */
const PROGRESS_EVERY_MS = 300;

/** Runs syncs (see the header for the steps). */
@Injectable()
export class SyncService {
  /** Logs one summary line per repo. */
  private readonly logger = new Logger(SyncService.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly git: GitClient,
    private readonly index: IndexRepository,
    private readonly lock: SyncLock,
    private readonly indexer: DocumentIndexer,
    private readonly events: EventPublisher,
  ) {}

  /** Runs a sync and waits for it. Used by the CLI, the scheduler and tests. */
  async runNow(options: SyncOptions): Promise<RepoSyncResult[]> {
    const configs = await this.selectRepos(options.repo);
    const held = await this.lock.tryAcquire();
    if (!held) throw new SyncBusyError();
    return this.runLocked(held, configs, options);
  }

  /**
   * Starts a sync in the background and returns once the lock is held, so the caller learns
   * immediately whether it started. Progress is visible in the sync log.
   */
  async start(options: SyncOptions): Promise<string[]> {
    const configs = await this.selectRepos(options.repo);
    const held = await this.lock.tryAcquire();
    if (!held) throw new SyncBusyError();
    this.runLocked(held, configs, options).catch((error: unknown) => {
      this.logger.error(`Background sync failed: ${(error as Error).message}`);
    });
    return configs.map((c) => c.name);
  }

  /** Loads repos.yaml and returns all repos, or just the one asked for (404 if unknown). */
  private async selectRepos(name?: string): Promise<RepoConfig[]> {
    const configs = await loadReposConfig(this.env.REPOS_CONFIG);
    if (name === undefined) return configs;
    const match = configs.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (!match) throw new UnknownRepoError(name);
    return [match];
  }

  /** Syncs the given repos one after another while holding the lock, publishing events as it goes. */
  private async runLocked(
    held: HeldLock,
    configs: RepoConfig[],
    options: SyncOptions,
  ): Promise<RepoSyncResult[]> {
    try {
      if (options.repo === undefined) {
        const removed = await this.index.deleteReposExcept(configs.map((c) => c.name));
        if (removed.length > 0)
          this.logger.log(`Removed repos no longer in repos.yaml: ${removed.join(', ')}`);
      }
      const rows = await this.index.upsertRepos(configs);
      await this.events.publish({
        type: 'sync.started',
        trigger: options.trigger,
        repos: configs.map((c) => c.name),
      });
      const results: RepoSyncResult[] = [];
      for (const config of configs) {
        const row = rows.get(config.name);
        if (!row) throw new Error(`Repo row missing for ${config.name}`);
        await this.events.publish({ type: 'sync.repo.started', repo: config.name });
        const result = await this.syncRepo(config, row, options);
        this.logResult(result);
        await this.publishFinished(result);
        results.push(result);
      }
      await this.markStaleQuestions();
      await this.events.publish({
        type: 'sync.finished',
        repos: results.length,
        failed: results.filter((r) => r.status === 'failed').length,
      });
      return results;
    } finally {
      await held.release();
    }
  }

  /**
   * After the notes changed, flags interview questions built from text that is no longer there
   * and tells the web app. A failure here is logged, never fails the sync.
   */
  private async markStaleQuestions(): Promise<void> {
    try {
      const count = await this.index.markStaleQuestions();
      if (count > 0) {
        this.logger.log(`${String(count)} interview questions are now out of date`);
        await this.events.publish({ type: 'questions.stale', count });
      }
    } catch (error) {
      this.logger.warn(`Could not check for out-of-date questions: ${(error as Error).message}`);
    }
  }

  /**
   * Syncs one repo: update the clone, work out what changed, index it, record the run.
   * Never throws: a failure is recorded and returned as a failed result.
   */
  private async syncRepo(
    config: RepoConfig,
    row: RepoRow,
    options: SyncOptions,
  ): Promise<RepoSyncResult> {
    const startedAt = Date.now();
    const runId = await this.index.startRun(row.id, options.trigger, row.lastIndexedSha);
    // Running totals for this repo, filled in file by file and saved in the sync log.
    const counts: RunCounts = {
      filesChanged: 0,
      chunksAdded: 0,
      chunksRemoved: 0,
      chunksEmbedded: 0,
    };
    // The commit being indexed (known once the clone is updated) and how the work list was
    // made; both are kept outside `try` so a failed run still records them.
    let toSha: string | null = null;
    let mode: RepoSyncResult['mode'] = 'unchanged';

    try {
      // PrepPilot's own clone of the repo, e.g. data/repos/DSA.
      const dir = join(this.env.DATA_DIR, config.name);
      toSha = await this.git.syncMirror(config.url, config.branch, dir);
      const configHash = repoConfigHash(config);
      const matcher = createFileMatcher(config.include, config.exclude);
      const stored = await this.index.documentsByPath(row.id);

      const work = await this.buildWorkList({ dir, row, toSha, configHash, matcher, stored });
      mode = work.mode;
      const progress = this.progressReporter(
        config.name,
        work.mode,
        work.process.length + work.remove.length,
      );
      await progress.report();

      // New and changed files first: a moved file's old chunks must still exist so their
      // embeddings can be reused before the old document is deleted.
      for (const path of work.process) {
        await this.indexFile({
          dir,
          path,
          config,
          repoId: row.id,
          stored: stored.get(path),
          counts,
        });
        await progress.fileDone();
      }
      for (const path of work.remove) {
        const document = stored.get(path);
        if (document) {
          counts.chunksRemoved += await this.index.deleteDocument(document.id);
          counts.filesChanged += 1;
        }
        await progress.fileDone();
      }

      await this.recordEditDates({ dir, repoId: row.id, work, lastSha: row.lastIndexedSha, toSha });
      await this.index.markIndexed(row.id, toSha, configHash);
      const durationMs = Date.now() - startedAt;
      await this.index.finishRun(runId, { ...counts, status: 'success', toSha, durationMs });
      return {
        repo: config.name,
        status: 'success',
        fromSha: row.lastIndexedSha,
        toSha,
        mode,
        ...counts,
        durationMs,
      };
    } catch (error) {
      const message = (error as Error).message;
      const durationMs = Date.now() - startedAt;
      await this.index.finishRun(runId, {
        ...counts,
        status: 'failed',
        toSha,
        error: message,
        durationMs,
      });
      return {
        repo: config.name,
        status: 'failed',
        fromSha: row.lastIndexedSha,
        toSha,
        mode,
        ...counts,
        durationMs,
        error: message,
      };
    }
  }

  /**
   * Decides what to look at. A full reconcile (every matching file) happens on the first sync,
   * after repos.yaml or the parser changed, or when the last indexed commit no longer exists
   * (force-push). Otherwise only the files in `git diff last..HEAD` are considered.
   */
  private async buildWorkList(input: {
    dir: string;
    row: RepoRow;
    toSha: string;
    configHash: string;
    matcher: FileMatcher;
    stored: Map<string, StoredDocument>;
  }): Promise<WorkList> {
    const { dir, row, toSha, configHash, matcher, stored } = input;
    const indexable = (path: string) => matcher(path) && isSupportedFile(path);
    const lastSha = row.lastIndexedSha;

    const canDiff =
      lastSha !== null && row.configHash === configHash && (await this.git.hasCommit(dir, lastSha));
    if (!canDiff) {
      const files = (await this.git.listFiles(dir)).filter(indexable);
      const current = new Set(files);
      return {
        mode: 'full',
        process: files,
        remove: [...stored.keys()].filter((p) => !current.has(p)),
      };
    }

    if (lastSha === toSha) return { mode: 'unchanged', process: [], remove: [] };

    const process: string[] = [];
    const remove: string[] = [];
    for (const change of await this.git.diff(dir, lastSha, toSha)) {
      if (change.status !== 'deleted' && indexable(change.path)) process.push(change.path);
      else if (stored.has(change.path)) remove.push(change.path);
    }
    return { mode: 'incremental', process, remove };
  }

  /** Reads, parses and saves one file, adding what changed to the run counts. */
  private async indexFile(input: {
    dir: string;
    path: string;
    config: RepoConfig;
    repoId: number;
    stored: StoredDocument | undefined;
    counts: RunCounts;
  }): Promise<void> {
    const { dir, path, config, repoId, stored, counts } = input;
    const content = await readFile(join(dir, path), 'utf8');
    const processed = processDocument({
      repoName: config.name,
      path,
      content,
      codePairs: config.codePairs,
    });
    if (!processed) return;

    const changes = await this.indexer.save({ owner: { repoId }, path, processed, stored });
    if (!changes) return;
    counts.filesChanged += 1;
    counts.chunksAdded += changes.chunksAdded;
    counts.chunksRemoved += changes.chunksRemoved;
    counts.chunksEmbedded += changes.chunksEmbedded;
  }

  /**
   * Stores when each note was last edited, from git, for the files this sync looked at and
   * for any note without a date yet. Uses one `git log` call: only the new commits when
   * that is enough, the whole history otherwise.
   */
  private async recordEditDates(input: {
    dir: string;
    repoId: number;
    work: WorkList;
    lastSha: string | null;
    toSha: string;
  }): Promise<void> {
    const { dir, repoId, work, lastSha, toSha } = input;
    const missing = await this.index.pathsWithoutChangedAt(repoId);
    const wanted = new Set([...work.process, ...missing]);
    if (wanted.size === 0) return;

    const onlyNewCommits = work.mode === 'incremental' && missing.length === 0 && lastSha !== null;
    const dates = await this.git.lastCommitDates(
      dir,
      onlyNewCommits ? { from: lastSha, to: toSha } : undefined,
    );
    await this.index.setChangedAt(repoId, new Map([...dates].filter(([path]) => wanted.has(path))));
  }

  /**
   * Publishes "done / total files" while a repo syncs, at most every 300 ms (a full sync of
   * DSA touches 319 files; the browser does not need 319 updates) plus the final count.
   */
  private progressReporter(repo: string, mode: RepoSyncResult['mode'], total: number) {
    let done = 0;
    let lastSentAt = 0;
    const report = async () => {
      lastSentAt = Date.now();
      await this.events.publish({ type: 'sync.repo.progress', repo, mode, done, total });
    };
    return {
      report,
      fileDone: async () => {
        done += 1;
        if (done === total || Date.now() - lastSentAt >= PROGRESS_EVERY_MS) await report();
      },
    };
  }

  /** Announces the result of one repo sync (shown live on the Repos & Sync page). */
  private async publishFinished(r: RepoSyncResult): Promise<void> {
    await this.events.publish({
      type: 'sync.repo.finished',
      repo: r.repo,
      status: r.status,
      mode: r.mode,
      filesChanged: r.filesChanged,
      chunksAdded: r.chunksAdded,
      chunksRemoved: r.chunksRemoved,
      chunksEmbedded: r.chunksEmbedded,
      durationMs: r.durationMs,
      error: r.error ?? null,
    });
  }

  /** Logs one line per repo, e.g. "DSA [incremental] ff6ec8b->a1b2c3d - 1 file changed - ...". */
  private logResult(r: RepoSyncResult): void {
    const range = `${r.fromSha?.slice(0, 7) ?? '(new)'}→${r.toSha?.slice(0, 7) ?? '?'}`;
    const files = `${r.filesChanged} ${r.filesChanged === 1 ? 'file' : 'files'} changed`;
    const summary =
      `${r.repo} [${r.mode}] ${range} · ${files} · ` +
      `+${r.chunksAdded} −${r.chunksRemoved} chunks · ${r.chunksEmbedded} embedded · ${r.durationMs} ms`;
    if (r.status === 'success') this.logger.log(summary);
    else this.logger.error(`${summary} · FAILED: ${r.error ?? 'unknown error'}`);
  }
}
