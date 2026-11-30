/**
 * Shared types and errors for the sync.
 *
 * Example RepoSyncResult (one row of the table `pnpm sync` prints):
 *   { repo: "Some-Important-Concepts", mode: "incremental",
 *     filesChanged: 1, chunksAdded: 1, chunksRemoved: 1, chunksEmbedded: 1 }
 *
 * The two errors become HTTP answers in sync.controller.ts:
 *   SyncBusyError -> 409,  UnknownRepoError -> 404
 */
import type { SyncTrigger } from '@preppilot/shared';

/** What to sync and who asked. */
export interface SyncOptions {
  trigger: SyncTrigger;
  /** Sync only this repo; all repos when omitted. */
  repo?: string;
}

/** The outcome of syncing one repo; one row of the `pnpm sync` table. */
export interface RepoSyncResult {
  repo: string;
  status: 'success' | 'failed';
  fromSha: string | null;
  toSha: string | null;
  /** `full` re-checks every file; `incremental` follows `git diff`; `unchanged` had no new commits. */
  mode: 'full' | 'incremental' | 'unchanged';
  filesChanged: number;
  chunksAdded: number;
  chunksRemoved: number;
  chunksEmbedded: number;
  durationMs: number;
  error?: string;
}

/** Thrown when a sync is requested while another one is running. */
export class SyncBusyError extends Error {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'SyncBusyError';
  constructor() {
    super('A sync is already running');
  }
}

/** Thrown when a requested repo is not in repos.yaml. */
export class UnknownRepoError extends Error {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'UnknownRepoError';
  constructor(readonly repo: string) {
    super(`Repo "${repo}" is not in repos.yaml`);
  }
}
