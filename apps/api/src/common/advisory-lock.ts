/**
 * A Postgres "advisory lock": a named lock that works across processes.
 *
 * Why: the API server and the command-line tools are separate processes, so an in-memory flag
 * cannot stop two of them from doing the same job at once. Postgres frees the lock by itself if
 * the holding process crashes.
 *
 * Used by the sync (one sync at a time) and the evals (one eval run at a time).
 * Example: const lock = await tryAdvisoryLock(pool, 7_100_001); if (!lock) -> "busy"
 */
import type { Pool, PoolClient } from 'pg';

/** A held lock; call `release` exactly once (extra calls do nothing). */
export interface HeldLock {
  release(): Promise<void>;
}

/** Takes the lock named by `key` if it is free; returns null if someone holds it. Never waits. */
export async function tryAdvisoryLock(pool: Pool, key: number): Promise<HeldLock | null> {
  // A session-level lock belongs to one connection, so that connection is kept until release.
  const client: PoolClient = await pool.connect();
  try {
    const { rows } = await client.query<{ locked: boolean }>(
      'select pg_try_advisory_lock($1) as locked',
      [key],
    );
    if (!rows[0]?.locked) {
      client.release();
      return null;
    }
  } catch (error) {
    client.release();
    throw error;
  }

  let released = false;
  return {
    release: async () => {
      if (released) return;
      released = true;
      try {
        await client.query('select pg_advisory_unlock($1)', [key]);
      } finally {
        client.release();
      }
    },
  };
}
