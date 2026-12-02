/**
 * The DATABASE TABLES, written in TypeScript (Drizzle).
 *
 * Why: this one file is the source of truth. Migrations (SQL in apps/api/drizzle)
 * are generated from it, and queries are type-checked against it.
 *
 * How the tables relate (one repo has many documents, and so on):
 *   repos --< documents --< chunks --< links
 *     \--< sync_runs
 *     \--< topic_stats                       (Phase 4: spaced repetition per topic)
 *   interview_sessions --< questions --< attempts   (Phase 4: mock interviews)
 *   agent_events                                     (Phase 3: every tool call by Claude)
 *   eval_runs --< eval_results                        (Phase 5: retrieval evals)
 *
 * Example rows after syncing your notes:
 *   repos:     Some-Important-Concepts (last_indexed_sha = 09e9825)
 *   documents: README.md
 *   chunks:    "Bloom Filter > Key Properties", lines 18-25, + 768 numbers
 *   sync_runs: 1 file changed, 1 chunk embedded
 *
 * To change a table: edit this file, then
 *   pnpm --filter @preppilot/api db:generate --name <what-changed>
 */
import type { EvalHit, EvalModeScore, EvalTarget, SearchMode } from '@preppilot/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  jsonb,
  customType,
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  vector,
} from 'drizzle-orm/pg-core';

/** nomic-embed-text produces 768-dimensional vectors. */
export const EMBEDDING_DIMENSIONS = 768;

/** Postgres full-text search vector (keyword search). Drizzle has no built-in type for it. */
const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

/** Which parser produced a document: markdown (.md), text (.txt) or code (.cpp, .js). */
export const documentKind = pgEnum('document_kind', ['markdown', 'text', 'code']);
/** What a link in a note points to; decides how (or whether) its content is fetched. */
export const linkKind = pgEnum('link_kind', ['chatgpt', 'youtube', 'article', 'other']);
/** What started a sync: the web app or API (manual), the 15-minute timer (schedule), or `pnpm sync` (cli). */
export const syncTrigger = pgEnum('sync_trigger', ['manual', 'schedule', 'cli']);
/** A sync run is running until it ends as success or failed. */
export const syncStatus = pgEnum('sync_status', ['running', 'success', 'failed']);
/**
 * What happened when we asked YouTube about a video:
 *   pending -> not asked yet     fetched -> title and channel stored as a chunk
 *   gone    -> deleted, private or not a video    failed -> network error; retried later
 */
export const videoStatus = pgEnum('video_status', ['pending', 'fetched', 'gone', 'failed']);

/** One row per notes repo in repos.yaml. */
export const repos = pgTable('repos', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  url: text('url').notNull(),
  branch: text('branch').notNull(),
  description: text('description'),
  topics: text('topics')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  /** Commit the index reflects; the next sync diffs from here. */
  lastIndexedSha: text('last_indexed_sha'),
  /** Hash of this repo's include/exclude rules and the parser version; a change forces a full reconcile. */
  configHash: text('config_hash'),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One row per unique YouTube URL found in the notes (Phase 1b).
 * Its title and channel come from YouTube's oEmbed API and are stored as a small chunk, so
 * asking about a topic also finds the videos you saved for it. When a URL disappears from
 * every note, its row (and its chunk) is deleted.
 */
export const videos = pgTable('videos', {
  id: serial('id').primaryKey(),
  url: text('url').notNull().unique(),
  status: videoStatus('status').notNull().default('pending'),
  title: text('title'),
  channel: text('channel'),
  /** Why the status is what it is, in plain words (e.g. "YouTube has no public video here"). */
  detail: text('detail'),
  attempts: integer('attempts').notNull().default(0),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One row per indexed file (repo_id set) or per YouTube video (video_id set), never both.
 * A video is stored like a note so search finds both the same way.
 */
export const documents = pgTable(
  'documents',
  {
    id: serial('id').primaryKey(),
    repoId: integer('repo_id').references(() => repos.id, { onDelete: 'cascade' }),
    videoId: integer('video_id').references(() => videos.id, { onDelete: 'cascade' }),
    /** Repo-relative path for notes; the URL for videos. */
    path: text('path').notNull(),
    kind: documentKind('kind').notNull(),
    title: text('title').notNull(),
    /** Hash of the file content plus parser version; unchanged files are skipped. */
    contentHash: text('content_hash').notNull(),
    /** Links the C++ and JS versions of the same problem (see `codePairs` in repos.yaml). */
    problemKey: text('problem_key'),
    /** Last time the row was written (also when only the parser changed). */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * When the note was last edited: the date of the last git commit that touched the file.
     * Filled in by the sync from `git log` (null until the first sync after this column was
     * added). Re-indexing a file (e.g. after a parser fix) does not change it, so
     * get_changes_since reports real edits. Null for videos.
     */
    changedAt: timestamp('changed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('documents_repo_path_idx').on(t.repoId, t.path),
    uniqueIndex('documents_video_idx').on(t.videoId),
    index('documents_problem_key_idx').on(t.problemKey),
    check('documents_one_owner', sql`(${t.repoId} is null) <> (${t.videoId} is null)`),
  ],
);

/** A searchable piece of a document. Only new `content_hash` values are embedded. */
export const chunks = pgTable(
  'chunks',
  {
    id: serial('id').primaryKey(),
    documentId: integer('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    /** Position of the chunk within its document. */
    ordinal: integer('ordinal').notNull(),
    headingPath: text('heading_path').array().notNull(),
    content: text('content').notNull(),
    contentHash: text('content_hash').notNull(),
    startLine: integer('start_line').notNull(),
    endLine: integer('end_line').notNull(),
    embedding: vector('embedding', { dimensions: EMBEDDING_DIMENSIONS }),
    embedModel: text('embed_model'),
    /**
     * Words of the chunk for keyword search, filled in by Postgres itself. Heading words get
     * weight A, body words weight B, so a match in a heading ranks higher.
     * Example: "Bloom Filter > Key Properties" + "No false negatives..." ->
     *   'bloom':1A 'filter':2A 'key':3A 'properti':4A 'fals':6B 'negat':7B ...
     */
    tsv: tsvector('tsv').generatedAlwaysAs(
      sql`setweight(to_tsvector('english', preppilot_join_text(heading_path)), 'A') || setweight(to_tsvector('english', content), 'B')`,
    ),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('chunks_document_idx').on(t.documentId),
    index('chunks_content_hash_idx').on(t.contentHash),
    // Fast "closest by meaning" search (approximate nearest neighbours, cosine distance).
    index('chunks_embedding_hnsw_idx').using('hnsw', t.embedding.op('vector_cosine_ops')),
    // Fast keyword search.
    index('chunks_tsv_idx').using('gin', t.tsv),
  ],
);

/** External links found in a chunk (ChatGPT shares, YouTube videos, articles). */
export const links = pgTable(
  'links',
  {
    id: serial('id').primaryKey(),
    chunkId: integer('chunk_id')
      .notNull()
      .references(() => chunks.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    kind: linkKind('kind').notNull(),
    label: text('label'),
  },
  (t) => [index('links_chunk_idx').on(t.chunkId), index('links_url_idx').on(t.url)],
);

/** One row per repo per sync; the sync log shown on the Repos page. */
export const syncRuns = pgTable(
  'sync_runs',
  {
    id: serial('id').primaryKey(),
    repoId: integer('repo_id')
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    trigger: syncTrigger('trigger').notNull(),
    status: syncStatus('status').notNull().default('running'),
    fromSha: text('from_sha'),
    toSha: text('to_sha'),
    filesChanged: integer('files_changed').notNull().default(0),
    chunksAdded: integer('chunks_added').notNull().default(0),
    chunksRemoved: integer('chunks_removed').notNull().default(0),
    /** Chunks actually sent to the embedding model (excludes reused embeddings). */
    chunksEmbedded: integer('chunks_embedded').notNull().default(0),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    durationMs: integer('duration_ms'),
  },
  (t) => [index('sync_runs_repo_started_idx').on(t.repoId, t.startedAt)],
);

/** Who called a tool: Claude Code / Desktop over MCP, or the in-app agent over the Claude API. */
export const agentSource = pgEnum('agent_source', ['mcp', 'claude-api']);
/** Whether a tool call worked. */
export const agentEventStatus = pgEnum('agent_event_status', ['ok', 'error']);

/**
 * One row per tool call by Claude (Phase 3): the activity feed and, later, Replay mode (Phase 6).
 * Written by whichever process ran the tool (MCP server or API) and announced with NOTIFY.
 *
 * Example row: session 3f2a..., client "claude-code", tool "search_notes",
 *   args { query: "consistent hashing" }, result "8 results, top: ...", 92 ms, ok
 */
export const agentEvents = pgTable(
  'agent_events',
  {
    id: serial('id').primaryKey(),
    sessionId: text('session_id').notNull(),
    client: text('client'),
    source: agentSource('source').notNull(),
    tool: text('tool').notNull(),
    args: jsonb('args').$type<Record<string, unknown>>().notNull(),
    resultSummary: text('result_summary'),
    status: agentEventStatus('status').notNull(),
    error: text('error'),
    latencyMs: integer('latency_ms').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('agent_events_created_idx').on(t.createdAt),
    index('agent_events_session_idx').on(t.sessionId),
  ],
);

/** Whether a mock interview is still running. */
export const interviewStatus = pgEnum('interview_status', ['active', 'ended']);

/**
 * One mock interview (Phase 4), started by Claude with start_session.
 * `agent_session_id` is the agent_events session of the Claude connection that ran it, so the
 * Interview page can show every tool call made during the interview.
 *
 * Example row: round "lld", focus null, client "claude-code", active, started 10:40
 */
export const interviewSessions = pgTable(
  'interview_sessions',
  {
    id: serial('id').primaryKey(),
    /** The round name from repos.yaml, e.g. "lld". */
    roundType: text('round_type').notNull(),
    /** Its readable name at the time, e.g. "Low-level design" (kept if repos.yaml changes). */
    roundLabel: text('round_label').notNull(),
    /** Optional narrower subject, e.g. "design patterns". */
    focus: text('focus'),
    status: interviewStatus('status').notNull().default('active'),
    source: agentSource('source').notNull(),
    client: text('client'),
    agentSessionId: text('agent_session_id').notNull(),
    /** Claude's closing summary, from end_session. */
    summary: text('summary'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [index('interview_sessions_started_idx').on(t.startedAt)],
);

/**
 * The source notes of a question, as they were when it was picked. Links are pinned to the
 * commit indexed then, so they keep showing the exact text after the note changes.
 */
export interface QuestionSourceSnapshot {
  chunkId: number;
  headingPath: string[];
  repo: string;
  path: string;
  startLine: number;
  endLine: number;
  url: string | null;
}

/**
 * One question of an interview. next_question creates it (topic and source chunks), then
 * ask_question fills in the exact wording.
 *
 * `chunk_ids` and `chunk_hashes` record which text the question was built from. After each sync,
 * a question whose chunk is gone or has a new hash is marked `is_stale` (out of date).
 */
export const questions = pgTable(
  'questions',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .notNull()
      .references(() => interviewSessions.id, { onDelete: 'cascade' }),
    /** 1 for the first question of the interview, 2 for the next, and so on. */
    ordinal: integer('ordinal').notNull(),
    repoId: integer('repo_id')
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    /** "Section > Subsection" of the notes, the same key as topic_stats.topic. */
    topic: text('topic').notNull(),
    /** The exact wording Claude asked; null until ask_question. */
    text: text('text'),
    chunkIds: integer('chunk_ids').array().notNull(),
    chunkHashes: text('chunk_hashes').array().notNull(),
    sources: jsonb('sources').$type<QuestionSourceSnapshot[]>().notNull(),
    isStale: boolean('is_stale').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    askedAt: timestamp('asked_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('questions_session_ordinal_idx').on(t.sessionId, t.ordinal)],
);

/** The user's answer to a question and Claude's score (0-10) and feedback. One per question. */
export const attempts = pgTable(
  'attempts',
  {
    id: serial('id').primaryKey(),
    questionId: integer('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    answer: text('answer').notNull(),
    score: integer('score').notNull(),
    feedback: text('feedback').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('attempts_question_idx').on(t.questionId),
    check('attempts_score_range', sql`${t.score} between 0 and 10`),
  ],
);

/**
 * Spaced repetition per topic (simple SM-2), updated after every scored answer.
 * A low score brings the topic back tomorrow; good scores push it further out each time.
 *
 * Example row: Some-Important-Concepts · "Some Important Concepts > Bloom Filter" ·
 *   ease 2.36, interval 6 days, avg 7.5 over 2 answers, due 2026-12-08
 */
export const topicStats = pgTable(
  'topic_stats',
  {
    id: serial('id').primaryKey(),
    repoId: integer('repo_id')
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    topic: text('topic').notNull(),
    /** SM-2 "easiness": how fast the interval grows (starts at 2.5, never below 1.3). */
    ease: doublePrecision('ease').notNull(),
    intervalDays: integer('interval_days').notNull(),
    /** Good answers in a row (reset by a weak one). */
    repetitions: integer('repetitions').notNull(),
    attempts: integer('attempts').notNull(),
    avgScore: doublePrecision('avg_score').notNull(),
    lastScore: integer('last_score').notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('topic_stats_repo_topic_idx').on(t.repoId, t.topic),
    index('topic_stats_due_idx').on(t.dueAt),
  ],
);

/** What started an eval run: the Run evals button (manual) or `pnpm evals` (cli). */
export const evalTrigger = pgEnum('eval_trigger', ['manual', 'cli']);

/**
 * One eval run (Phase 5): every question in evals.yaml asked with each chosen search mode.
 * The scores per mode are written when the run finishes.
 *
 * Example row: modes [hybrid, vector, keyword], 31 cases, success,
 *   scores [{ mode: "hybrid", hitAt5: 0.87, mrr: 0.74, hits: 27, cases: 31 }, ...]
 */
export const evalRuns = pgTable(
  'eval_runs',
  {
    id: serial('id').primaryKey(),
    trigger: evalTrigger('trigger').notNull(),
    status: syncStatus('status').notNull().default('running'),
    modes: jsonb('modes').$type<SearchMode[]>().notNull(),
    caseCount: integer('case_count').notNull(),
    /** Fingerprint of the questions, so runs over different question sets can be told apart. */
    casesHash: text('cases_hash').notNull(),
    /** Chunks in the index when the run started. */
    chunkCount: integer('chunk_count').notNull(),
    scores: jsonb('scores').$type<EvalModeScore[]>().notNull().default([]),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    durationMs: integer('duration_ms'),
  },
  (t) => [index('eval_runs_started_idx').on(t.startedAt)],
);

/**
 * One question asked with one search mode in an eval run, and what came back.
 *
 * Example row: run 3, "cap-theorem", hybrid, rank 1,
 *   results [{ rank: 1, label: "namaste-frontend-system-design · Backend System Design/Readme.md",
 *              relevant: true, ... }, ...]
 */
export const evalResults = pgTable(
  'eval_results',
  {
    id: serial('id').primaryKey(),
    runId: integer('run_id')
      .notNull()
      .references(() => evalRuns.id, { onDelete: 'cascade' }),
    caseId: text('case_id').notNull(),
    question: text('question').notNull(),
    mode: text('mode').$type<SearchMode>().notNull(),
    /** Position of the first correct result (1 = top); null when it is not in the top 10. */
    rank: integer('rank'),
    expected: jsonb('expected').$type<EvalTarget[]>().notNull(),
    results: jsonb('results').$type<EvalHit[]>().notNull(),
  },
  (t) => [uniqueIndex('eval_results_run_case_mode_idx').on(t.runId, t.caseId, t.mode)],
);

/** One row of `repos`, as Drizzle returns it. */
export type RepoRow = typeof repos.$inferSelect;
/** One row of `documents`, as Drizzle returns it. */
export type DocumentRow = typeof documents.$inferSelect;
/** One row of `chunks`, as Drizzle returns it. */
export type ChunkRow = typeof chunks.$inferSelect;
/** One row of `sync_runs`, as Drizzle returns it. */
export type SyncRunRow = typeof syncRuns.$inferSelect;
/** One row of `videos`, as Drizzle returns it. */
export type VideoRow = typeof videos.$inferSelect;
/** One row of `agent_events`, as Drizzle returns it. */
export type AgentEventRow = typeof agentEvents.$inferSelect;
/** One row of `interview_sessions`, as Drizzle returns it. */
export type InterviewSessionRow = typeof interviewSessions.$inferSelect;
/** One row of `questions`, as Drizzle returns it. */
export type QuestionRow = typeof questions.$inferSelect;
/** One row of `topic_stats`, as Drizzle returns it. */
export type TopicStatsRow = typeof topicStats.$inferSelect;
/** One row of `eval_runs`, as Drizzle returns it. */
export type EvalRunRow = typeof evalRuns.$inferSelect;
/** One row of `eval_results`, as Drizzle returns it. */
export type EvalResultRow = typeof evalResults.$inferSelect;
