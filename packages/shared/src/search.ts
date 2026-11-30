/**
 * The shapes of GET /search: what you can ask, and what comes back.
 *
 * Example request:  /search?q=bloom filter false positives&mode=hybrid&repo=Some-Important-Concepts
 * Example result:
 *   { headingPath: ["Some Important Concepts", "Bloom Filter", "Key Properties"],
 *     source: { type: "note", repo: "Some-Important-Concepts", path: "README.md",
 *               url: "https://github.com/.../blob/09e9825.../README.md#L18-L25" },
 *     matchedBy: ["vector", "keyword"], score: 0.0328, ... }
 */
import { z } from 'zod';

/** hybrid = meaning + exact words (default) · vector = meaning only · keyword = exact words only */
export const SearchModeSchema = z.enum(['hybrid', 'vector', 'keyword']);
/** hybrid, vector or keyword. */
export type SearchMode = z.infer<typeof SearchModeSchema>;

/** notes = your repos · videos = YouTube titles · all = both */
export const SearchKindSchema = z.enum(['all', 'notes', 'videos']);
/** all, notes or videos. */
export type SearchKind = z.infer<typeof SearchKindSchema>;

/**
 * Every GET /search parameter, with its default.
 * Example: { q: "bloom filter" } becomes { q, mode: "hybrid", kind: "all", repos: [], limit: 10 }.
 */
export const SearchQuerySchema = z.object({
  q: z.string().trim().min(1, 'Type something to search for').max(500),
  mode: SearchModeSchema.default('hybrid'),
  kind: SearchKindSchema.default('all'),
  /** Only these repos (empty = all). Sent as `repo=DSA&repo=NodeJs` or `repo=DSA,NodeJs`. */
  repos: z.array(z.string().min(1)).default([]),
  /** Only files whose path starts with this, e.g. `General-DSA-Questions/Graph`. */
  pathPrefix: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});
/** A validated search request. */
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

/** A result from a note: repo, file and GitHub line link. */
const NoteSourceSchema = z.object({
  type: z.literal('note'),
  repo: z.string(),
  path: z.string(),
  /** Link to the exact lines on GitHub, pinned to the indexed commit (null if not on GitHub). */
  url: z.string().nullable(),
});
/** A result from a YouTube video: its URL, title and channel. */
const VideoSourceSchema = z.object({
  type: z.literal('video'),
  url: z.string(),
  title: z.string().nullable(),
  channel: z.string().nullable(),
});
/** Where a result comes from: a note or a video (told apart by `type`). */
export const SearchSourceSchema = z.discriminatedUnion('type', [
  NoteSourceSchema,
  VideoSourceSchema,
]);
/** A note source or a video source. */
export type SearchSource = z.infer<typeof SearchSourceSchema>;

/** One search result (see the header example). */
export const SearchResultSchema = z.object({
  chunkId: z.number().int(),
  headingPath: z.array(z.string()),
  source: SearchSourceSchema,
  lines: z.object({ start: z.number().int(), end: z.number().int() }),
  /**
   * A short excerpt. Matched words are wrapped in the control characters \u0001 and \u0002,
   * so the web app can bold them without ever rendering HTML from the database.
   */
  snippet: z.string(),
  /** Fused rank score (higher is better); only meaningful to compare results of one search. */
  score: z.number(),
  /** Cosine similarity to the question (0-1), when vector search found this chunk. */
  similarity: z.number().nullable(),
  matchedBy: z.array(z.enum(['vector', 'keyword'])),
  /** The same content elsewhere, e.g. the JavaScript twin of a C++ solution. */
  alsoIn: z.array(z.object({ label: z.string(), url: z.string().nullable() })),
});
/** One search result. */
export type SearchResult = z.infer<typeof SearchResultSchema>;

/** The whole GET /search answer: the question, mode, time taken and results. */
export const SearchResponseSchema = z.object({
  query: z.string(),
  mode: SearchModeSchema,
  tookMs: z.number().int().nonnegative(),
  results: z.array(SearchResultSchema),
});
/** The whole GET /search answer. */
export type SearchResponse = z.infer<typeof SearchResponseSchema>;

/** Dashboard numbers (GET /stats). */
export const IndexStatsSchema = z.object({
  repos: z.number().int().nonnegative(),
  documents: z.number().int().nonnegative(),
  noteChunks: z.number().int().nonnegative(),
  videos: z.number().int().nonnegative(),
  lastSyncAt: z.iso.datetime({ offset: true }).nullable(),
});
/** Example: { repos: 8, documents: 367, noteChunks: 1933, videos: 130, lastSyncAt: "..." }. */
export type IndexStats = z.infer<typeof IndexStatsSchema>;
