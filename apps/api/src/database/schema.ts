/**
 * The DATABASE TABLES, written in TypeScript (Drizzle).
 *
 * Why: this one file is the source of truth. Migrations (SQL in apps/api/drizzle)
 * are generated from it, and queries are type-checked against it.
 *
 * How the tables relate (one repo has many documents, and so on):
 *   repos --< documents --< chunks --< links
 *     \--< sync_runs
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
import { sql } from 'drizzle-orm';
import {
  check,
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
 * One row per tool call by Claude (Phase 3): the activity feed and, later, Replay mode.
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
