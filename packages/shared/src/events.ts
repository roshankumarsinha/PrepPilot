/**
 * Live events sent to the browser over GET /events (Server-Sent Events).
 *
 * They travel: sync (API, `pnpm sync` or the timer) -> Postgres NOTIFY -> API LISTEN ->
 * browser. Because they go through Postgres, a sync started in your terminal shows up live
 * in the web app too.
 *
 * Example sequence for one repo:
 *   { type: "sync.started", repos: ["Some-Important-Concepts"], trigger: "manual" }
 *   { type: "sync.repo.started", repo: "Some-Important-Concepts" }
 *   { type: "sync.repo.progress", repo: "...", mode: "incremental", done: 0, total: 1 }
 *   { type: "sync.repo.progress", repo: "...", mode: "incremental", done: 1, total: 1 }
 *   { type: "sync.repo.finished", repo: "...", status: "success", filesChanged: 1, chunksEmbedded: 1, ... }
 *   { type: "sync.finished", repos: 1, failed: 0 }
 */
import { z } from 'zod';
import { AgentEventSchema } from './agent.js';
import { EvalModeScoreSchema } from './evals.js';
import { SyncTriggerSchema } from './sync.js';

/** When an event happened (ISO date-time), stamped by the publisher. */
const at = z.iso.datetime({ offset: true });

/** Every event the API can send, told apart by its `type` field. */
export const AppEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('sync.started'),
    at,
    trigger: SyncTriggerSchema,
    repos: z.array(z.string()),
  }),
  z.object({ type: z.literal('sync.repo.started'), at, repo: z.string() }),
  z.object({
    type: z.literal('sync.repo.progress'),
    at,
    repo: z.string(),
    mode: z.enum(['full', 'incremental', 'unchanged']),
    /** Files handled so far, out of `total` files to look at in this sync. */
    done: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('sync.repo.finished'),
    at,
    repo: z.string(),
    status: z.enum(['success', 'failed']),
    mode: z.enum(['full', 'incremental', 'unchanged']),
    filesChanged: z.number().int().nonnegative(),
    chunksAdded: z.number().int().nonnegative(),
    chunksRemoved: z.number().int().nonnegative(),
    chunksEmbedded: z.number().int().nonnegative(),
    durationMs: z.number().int().nonnegative(),
    error: z.string().nullable(),
  }),
  z.object({
    type: z.literal('sync.finished'),
    at,
    repos: z.number().int(),
    failed: z.number().int(),
  }),
  /** A tool was called by Claude (Code, Desktop or the in-app agent). */
  z.object({ type: z.literal('agent.tool_called'), at, event: AgentEventSchema }),
  /**
   * An interview changed (Phase 4): started, a question was picked or asked, an answer was
   * scored, or it ended. The web app re-fetches that interview.
   */
  z.object({
    type: z.literal('interview.updated'),
    at,
    interviewId: z.number().int(),
    change: z.enum(['started', 'question', 'asked', 'answered', 'ended']),
  }),
  /** A sync changed notes that past questions were built from; those questions are now out of date. */
  z.object({ type: z.literal('questions.stale'), at, count: z.number().int().positive() }),
  /** An eval run (Phase 5) asked one more question; `done` of `total` searches are finished. */
  z.object({
    type: z.literal('evals.progress'),
    at,
    runId: z.number().int(),
    done: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  }),
  /** An eval run finished (or failed); the Evals page re-fetches its runs. */
  z.object({
    type: z.literal('evals.finished'),
    at,
    runId: z.number().int(),
    status: z.enum(['success', 'failed']),
    scores: z.array(EvalModeScoreSchema),
  }),
  z.object({
    type: z.literal('videos.finished'),
    at,
    checked: z.number().int(),
    fetched: z.number().int(),
    chunksEmbedded: z.number().int(),
  }),
]);
/** One live event (see the example sequence in the header). */
export type AppEvent = z.infer<typeof AppEventSchema>;

/** An event before it is stamped with its time (`at` is added when it is published). */
export type AppEventInput = AppEvent extends infer E
  ? E extends AppEvent
    ? Omit<E, 'at'>
    : never
  : never;
