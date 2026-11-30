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
export type SearchMode = z.infer<typeof SearchModeSchema>;

/** notes = your repos · videos = YouTube titles · all = both */
export const SearchKindSchema = z.enum(['all', 'notes', 'videos']);
export type SearchKind = z.infer<typeof SearchKindSchema>;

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
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

const NoteSourceSchema = z.object({
  type: z.literal('note'),
  repo: z.string(),
  path: z.string(),
  /** Link to the exact lines on GitHub, pinned to the indexed commit (null if not on GitHub). */
  url: z.string().nullable(),
});
const VideoSourceSchema = z.object({
  type: z.literal('video'),
  url: z.string(),
  title: z.string().nullable(),
  channel: z.string().nullable(),
});
export const SearchSourceSchema = z.discriminatedUnion('type', [
  NoteSourceSchema,
  VideoSourceSchema,
]);
export type SearchSource = z.infer<typeof SearchSourceSchema>;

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
export type SearchResult = z.infer<typeof SearchResultSchema>;

export const SearchResponseSchema = z.object({
  query: z.string(),
  mode: SearchModeSchema,
  tookMs: z.number().int().nonnegative(),
  results: z.array(SearchResultSchema),
});
export type SearchResponse = z.infer<typeof SearchResponseSchema>;

/** Dashboard numbers (GET /stats). */
export const IndexStatsSchema = z.object({
  repos: z.number().int().nonnegative(),
  documents: z.number().int().nonnegative(),
  noteChunks: z.number().int().nonnegative(),
  videos: z.number().int().nonnegative(),
  lastSyncAt: z.iso.datetime({ offset: true }).nullable(),
});
export type IndexStats = z.infer<typeof IndexStatsSchema>;
