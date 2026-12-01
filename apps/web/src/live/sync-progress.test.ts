/** TEST: turning live events into per-repo sync progress. */
import type { AppEvent } from '@preppilot/shared';
import { describe, expect, it } from 'vitest';
import { applyEvent, initialSyncProgress } from './sync-progress';

/** A fixed timestamp for every event. */
const at = '2026-11-29T12:00:00.000Z';
/** Feeds the events through the reducer in order and returns the final progress. */
const play = (events: AppEvent[]) => events.reduce(applyEvent, initialSyncProgress);

describe('applyEvent', () => {
  it('follows a sync from start to finish', () => {
    const started = play([
      { type: 'sync.started', at, trigger: 'manual', repos: ['DSA', 'NodeJs'] },
      { type: 'sync.repo.started', at, repo: 'DSA' },
      { type: 'sync.repo.progress', at, repo: 'DSA', mode: 'full', done: 120, total: 319 },
    ]);
    expect(started.active).toBe(true);
    expect(started.repos.map((r) => [r.repo, r.state, r.done, r.total])).toEqual([
      ['DSA', 'running', 120, 319],
      ['NodeJs', 'waiting', 0, 0],
    ]);

    const finished = play([
      { type: 'sync.started', at, trigger: 'manual', repos: ['DSA'] },
      {
        type: 'sync.repo.finished',
        at,
        repo: 'DSA',
        status: 'failed',
        mode: 'incremental',
        filesChanged: 0,
        chunksAdded: 0,
        chunksRemoved: 0,
        chunksEmbedded: 0,
        durationMs: 5,
        error: 'git fetch failed',
      },
      { type: 'sync.finished', at, repos: 1, failed: 1 },
    ]);
    expect(finished.active).toBe(false);
    expect(finished.repos[0]).toMatchObject({ state: 'failed', error: 'git fetch failed' });
  });

  it('ignores events that are not about syncing', () => {
    const state = play([
      { type: 'videos.finished', at, checked: 3, fetched: 3, chunksEmbedded: 3 },
    ]);
    expect(state).toEqual(initialSyncProgress);
  });
});
