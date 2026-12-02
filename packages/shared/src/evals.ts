/**
 * Shapes for retrieval evals (Phase 5): how well search finds the right note.
 *
 * evals.yaml lists questions with the note that answers each one. A run asks every question
 * with each search mode and records where the expected note came back:
 *   hit@5   share of questions whose answer is in the top 5 results
 *   MRR@10  mean of 1 / rank of the first correct result (0 when it is not in the top 10)
 *
 * Example score: { mode: "hybrid", hitAt5: 0.87, mrr: 0.74, hits: 27, cases: 31 }
 */
import { z } from 'zod';
import { SearchModeSchema } from './search.js';

/** An ISO date-time with a time-zone offset. */
const dateTime = z.iso.datetime({ offset: true });
/** A share between 0 and 1, e.g. 0.87 for 87%. */
const ratio = z.number().min(0).max(1);

/** manual = the Run evals button in the web app; cli = `pnpm evals`. */
export const EvalTriggerSchema = z.enum(['manual', 'cli']);
/** manual or cli. */
export type EvalTrigger = z.infer<typeof EvalTriggerSchema>;

/** running = still asking questions; success = finished; failed = stopped with an error. */
export const EvalRunStatusSchema = z.enum(['running', 'success', 'failed']);
/** running, success or failed. */
export type EvalRunStatus = z.infer<typeof EvalRunStatusSchema>;

/** How one search mode did over every question of a run. */
export const EvalModeScoreSchema = z.object({
  mode: SearchModeSchema,
  /** Share of questions with a correct result in the top 5. */
  hitAt5: ratio,
  /** Mean reciprocal rank over the top 10 (1 = always first). */
  mrr: ratio,
  /** Questions with a correct result in the top 5. */
  hits: z.number().int().nonnegative(),
  cases: z.number().int().nonnegative(),
});
/** One mode's score (see EvalModeScoreSchema). */
export type EvalModeScore = z.infer<typeof EvalModeScoreSchema>;

/** GET /evals/runs: one run, with a score per mode once it has finished. */
export const EvalRunSummarySchema = z.object({
  id: z.number().int(),
  trigger: EvalTriggerSchema,
  status: EvalRunStatusSchema,
  modes: z.array(SearchModeSchema),
  /** Questions in evals.yaml at the time of the run. */
  caseCount: z.number().int().nonnegative(),
  /**
   * Fingerprint of the questions. Runs with different fingerprints asked different questions,
   * so their numbers are not directly comparable.
   */
  casesHash: z.string(),
  /** Chunks in the index when the run started. */
  chunkCount: z.number().int().nonnegative(),
  /** Searches done so far, out of `total` (caseCount × modes). */
  done: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  /** One entry per mode, filled in when the run finishes. */
  scores: z.array(EvalModeScoreSchema),
  error: z.string().nullable(),
  startedAt: dateTime,
  finishedAt: dateTime.nullable(),
  durationMs: z.number().int().nullable(),
});
/** One eval run in the list (see EvalRunSummarySchema). */
export type EvalRunSummary = z.infer<typeof EvalRunSummarySchema>;

/** One place in the notes that answers a question (from evals.yaml). */
export const EvalTargetSchema = z.object({
  repo: z.string(),
  path: z.string(),
  section: z.string().nullable(),
  text: z.string().nullable(),
});
/** One expected answer location (see EvalTargetSchema). */
export type EvalTarget = z.infer<typeof EvalTargetSchema>;

/** One search result as the eval saw it, and whether it was a correct answer. */
export const EvalHitSchema = z.object({
  rank: z.number().int().positive(),
  chunkId: z.number().int(),
  /** "repo · path" for a note, the title for a video. */
  label: z.string(),
  headingPath: z.array(z.string()),
  url: z.string().nullable(),
  relevant: z.boolean(),
});
/** One returned result (see EvalHitSchema). */
export type EvalHit = z.infer<typeof EvalHitSchema>;

/** How one question did with one mode. */
export const EvalCaseResultSchema = z.object({
  caseId: z.string(),
  question: z.string(),
  mode: SearchModeSchema,
  /** Position of the first correct result (1 = top); null when not in the top 10. */
  rank: z.number().int().positive().nullable(),
  expected: z.array(EvalTargetSchema),
  /** The top 10 results returned, best first. */
  results: z.array(EvalHitSchema),
});
/** One question × mode result (see EvalCaseResultSchema). */
export type EvalCaseResult = z.infer<typeof EvalCaseResultSchema>;

/** GET /evals/runs/:id: the run and every question's result. */
export const EvalRunDetailSchema = EvalRunSummarySchema.extend({
  results: z.array(EvalCaseResultSchema),
});
/** One whole run (see EvalRunDetailSchema). */
export type EvalRunDetail = z.infer<typeof EvalRunDetailSchema>;

/** POST /evals/run body: which modes to compare (all three when left out). */
export const StartEvalsSchema = z.object({
  modes: z.array(SearchModeSchema).min(1).optional(),
});
/** The POST /evals/run body (see StartEvalsSchema). */
export type StartEvals = z.infer<typeof StartEvalsSchema>;

/** POST /evals/run reply: the run that was started in the background. */
export const EvalStartedSchema = z.object({ started: z.literal(true), runId: z.number().int() });
/** The POST /evals/run reply (see EvalStartedSchema). */
export type EvalStarted = z.infer<typeof EvalStartedSchema>;
