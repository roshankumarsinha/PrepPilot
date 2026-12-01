/**
 * Shapes for the Mock Interviewer (Phase 4): interview rounds, sessions with their questions
 * and answers, and the Progress page (spaced repetition per topic).
 *
 * A round (e.g. "lld") is defined in repos.yaml and says which notes its questions come from.
 * Claude runs the interview through the MCP tools; the web app shows it live from these shapes.
 *
 * Example question as the web app sees it:
 *   { ordinal: 1, repo: "Some-Important-Concepts", topic: "Some Important Concepts > Bloom Filter",
 *     text: "How does a bloom filter answer 'is X in the set?'", attempt: { score: 7, ... } }
 */
import { z } from 'zod';
import { AgentEventSchema, AgentSourceSchema } from './agent.js';

/** An ISO date-time with a time-zone offset. */
const dateTime = z.iso.datetime({ offset: true });
/** A score Claude gives an answer: 0 (no answer) to 10 (interview-ready). */
export const ScoreSchema = z.number().int().min(0).max(10);

/**
 * GET /interviews/rounds — the round types from repos.yaml, with how many topics each can ask about.
 * Example: { name: "lld", label: "Low-level design", topics: 9,
 *            sources: [{ repo: "namaste-frontend-system-design", paths: ["Design Patterns/"] }] }
 */
export const RoundSchema = z.object({
  name: z.string(),
  label: z.string(),
  sources: z.array(z.object({ repo: z.string(), paths: z.array(z.string()) })),
  topics: z.number().int().nonnegative(),
});
/** One interview round type (see RoundSchema). */
export type Round = z.infer<typeof RoundSchema>;

/** active = still running; ended = end_session was called. */
export const InterviewStatusSchema = z.enum(['active', 'ended']);
/** active or ended. */
export type InterviewStatus = z.infer<typeof InterviewStatusSchema>;

/** GET /interviews — one interview in the list, with its running score. */
export const InterviewSummarySchema = z.object({
  id: z.number().int(),
  roundType: z.string(),
  roundLabel: z.string(),
  /** Optional narrower subject the user asked for, e.g. "design patterns". */
  focus: z.string().nullable(),
  status: InterviewStatusSchema,
  /** e.g. "claude-code"; see the Activity page for the readable names. */
  client: z.string().nullable(),
  source: AgentSourceSchema,
  startedAt: dateTime,
  endedAt: dateTime.nullable(),
  /** Questions picked so far (including one not answered yet). */
  questionCount: z.number().int().nonnegative(),
  answered: z.number().int().nonnegative(),
  /** Average score of the answered questions; null before the first answer. */
  avgScore: z.number().nullable(),
});
/** One interview in the list (see InterviewSummarySchema). */
export type InterviewSummary = z.infer<typeof InterviewSummarySchema>;

/**
 * One note a question was built from, as it was when the question was asked.
 * The link is pinned to the commit indexed at that time, so it still shows the exact text
 * even after the note changes (when `stillCurrent` becomes false).
 */
export const QuestionSourceSchema = z.object({
  chunkId: z.number().int(),
  headingPath: z.array(z.string()),
  repo: z.string(),
  path: z.string(),
  lines: z.object({ start: z.number().int(), end: z.number().int() }),
  url: z.string().nullable(),
  /** false once this part of the note was edited or removed (the question is then out of date). */
  stillCurrent: z.boolean(),
});
/** One source note of a question (see QuestionSourceSchema). */
export type QuestionSource = z.infer<typeof QuestionSourceSchema>;

/** The user's answer to a question and how Claude scored it. */
export const AttemptSchema = z.object({
  answer: z.string(),
  score: ScoreSchema,
  /** Markdown: what was good, what was missing, with links to the notes. */
  feedback: z.string(),
  createdAt: dateTime,
});
/** One scored answer (see AttemptSchema). */
export type Attempt = z.infer<typeof AttemptSchema>;

/** One question of an interview: its topic, wording, sources and (once answered) the attempt. */
export const InterviewQuestionSchema = z.object({
  id: z.number().int(),
  /** 1 for the first question of the interview, 2 for the next, and so on. */
  ordinal: z.number().int().positive(),
  repo: z.string(),
  /** "Section > Subsection" of the notes, e.g. "Design Patterns > Singleton". */
  topic: z.string(),
  /** The exact wording Claude asked; null while Claude is still writing it. */
  text: z.string().nullable(),
  /** true once any of its source notes changed after it was asked. */
  isStale: z.boolean(),
  askedAt: dateTime.nullable(),
  sources: z.array(QuestionSourceSchema),
  attempt: AttemptSchema.nullable(),
});
/** One question with its answer (see InterviewQuestionSchema). */
export type InterviewQuestion = z.infer<typeof InterviewQuestionSchema>;

/** GET /interviews/:id — the whole interview: transcript, sources and the tool calls behind it. */
export const InterviewDetailSchema = InterviewSummarySchema.extend({
  /** Claude's closing summary, written at end_session. */
  summary: z.string().nullable(),
  questions: z.array(InterviewQuestionSchema),
  /** Every tool call Claude made while this interview ran, oldest first. */
  timeline: z.array(AgentEventSchema),
});
/** One whole interview (see InterviewDetailSchema). */
export type InterviewDetail = z.infer<typeof InterviewDetailSchema>;

/**
 * Spaced-repetition state of one topic (simple SM-2).
 * Example: { topic: "Design Patterns > Singleton", avgScore: 4.5, intervalDays: 1, dueAt: tomorrow }
 */
export const TopicProgressSchema = z.object({
  repo: z.string(),
  /** "Section > Subsection". */
  topic: z.string(),
  /** The first part of the topic, used to group the heatmap. */
  section: z.string(),
  attempts: z.number().int().nonnegative(),
  avgScore: z.number(),
  lastScore: ScoreSchema,
  /** How fast the interval grows (SM-2 "easiness", 1.3 or more). */
  ease: z.number(),
  intervalDays: z.number().int().nonnegative(),
  dueAt: dateTime,
  lastReviewedAt: dateTime,
});
/** One topic's review state (see TopicProgressSchema). */
export type TopicProgress = z.infer<typeof TopicProgressSchema>;

/** GET /progress — everything the Progress page and the Dashboard's weakest topics need. */
export const ProgressResponseSchema = z.object({
  totals: z.object({
    interviews: z.number().int().nonnegative(),
    answers: z.number().int().nonnegative(),
    avgScore: z.number().nullable(),
    topicsPracticed: z.number().int().nonnegative(),
    /** Topics whose next review date has passed. */
    dueNow: z.number().int().nonnegative(),
  }),
  /** Every practised topic, weakest first. */
  topics: z.array(TopicProgressSchema),
  /** Average score per repo and section, for the heatmap. */
  heatmap: z.array(
    z.object({
      repo: z.string(),
      section: z.string(),
      avgScore: z.number(),
      attempts: z.number().int().nonnegative(),
      topics: z.number().int().nonnegative(),
    }),
  ),
  /** Average score per day, oldest first, for the trend chart. */
  trend: z.array(
    z.object({
      day: z.iso.date(),
      avgScore: z.number(),
      answers: z.number().int().nonnegative(),
    }),
  ),
});
/** The Progress page data (see ProgressResponseSchema). */
export type ProgressResponse = z.infer<typeof ProgressResponseSchema>;
