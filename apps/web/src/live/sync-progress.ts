/**
 * Turns the stream of live events into "what is each repo doing right now".
 *
 * Example: after these events
 *   sync.started (repos: DSA, NodeJs) -> sync.repo.started DSA -> sync.repo.progress DSA 120/319
 * the state is:
 *   { active: true, repos: [ { repo: 'DSA', state: 'running', done: 120, total: 319 },
 *                            { repo: 'NodeJs', state: 'waiting', done: 0, total: 0 } ] }
 *
 * A pure function (no React), so it is easy to test.
 */
import type { AppEvent } from '@preppilot/shared';

/** Where one repo is in the current sync. */
export type RepoSyncState = 'waiting' | 'running' | 'done' | 'failed';

/** Everything the progress panel shows for one repo. */
export interface RepoProgress {
  repo: string;
  state: RepoSyncState;
  done: number;
  total: number;
  mode: 'full' | 'incremental' | 'unchanged' | null;
  filesChanged: number;
  chunksEmbedded: number;
  error: string | null;
}

/** The whole sync as seen through live events. */
export interface SyncProgress {
  /** True from "sync.started" until "sync.finished". */
  active: boolean;
  repos: RepoProgress[];
  startedAt: string | null;
  finishedAt: string | null;
}

/** Nothing has happened yet: no sync, no repos. */
export const initialSyncProgress: SyncProgress = {
  active: false,
  repos: [],
  startedAt: null,
  finishedAt: null,
};

/** Returns the new progress after one event (a reducer: never changes `progress` itself). */
export function applyEvent(progress: SyncProgress, event: AppEvent): SyncProgress {
  const update = (repo: string, change: Partial<RepoProgress>): SyncProgress => ({
    ...progress,
    repos: progress.repos.map((r) => (r.repo === repo ? { ...r, ...change } : r)),
  });

  switch (event.type) {
    case 'sync.started':
      return {
        active: true,
        startedAt: event.at,
        finishedAt: null,
        repos: event.repos.map((repo) => ({
          repo,
          state: 'waiting',
          done: 0,
          total: 0,
          mode: null,
          filesChanged: 0,
          chunksEmbedded: 0,
          error: null,
        })),
      };
    case 'sync.repo.started':
      return update(event.repo, { state: 'running' });
    case 'sync.repo.progress':
      return update(event.repo, {
        state: 'running',
        done: event.done,
        total: event.total,
        mode: event.mode,
      });
    case 'sync.repo.finished':
      return update(event.repo, {
        state: event.status === 'success' ? 'done' : 'failed',
        mode: event.mode,
        filesChanged: event.filesChanged,
        chunksEmbedded: event.chunksEmbedded,
        error: event.error,
      });
    case 'sync.finished':
      return { ...progress, active: false, finishedAt: event.at };
    default:
      return progress;
  }
}
