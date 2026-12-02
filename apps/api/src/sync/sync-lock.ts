/**
 * Makes sure only ONE sync runs at a time.
 *
 * Why: the 15-minute timer and a manual `pnpm sync` could start together and both
 * insert the same chunks twice. Think of it as the only key to a room: whoever has
 * it syncs, everyone else gets "A sync is already running".
 *
 * How: a Postgres advisory lock (common/advisory-lock.ts). It works across processes (API
 * server, CLI and the MCP server), and Postgres frees it automatically if a process crashes.
 */
import { Injectable } from '@nestjs/common';
import { tryAdvisoryLock, type HeldLock } from '../common/advisory-lock';
import { DatabaseService } from '../database/database.service';

export type { HeldLock } from '../common/advisory-lock';

/** Arbitrary constant naming the "sync" advisory lock across every PrepPilot process. */
const SYNC_LOCK_KEY = 7_100_001;

/** Ensures only one sync runs at a time, across every PrepPilot process. */
@Injectable()
export class SyncLock {
  constructor(private readonly database: DatabaseService) {}

  /** Returns the lock, or null if another sync holds it. Never waits. */
  tryAcquire(): Promise<HeldLock | null> {
    return tryAdvisoryLock(this.database.pool, SYNC_LOCK_KEY);
  }
}
