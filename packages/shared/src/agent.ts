/**
 * Shapes for the agent side of PrepPilot (Phase 3): the four note tools, the tool-call log
 * (activity feed), and the in-app "Ask" feature.
 *
 * The four note tools are used by Claude Code / Claude Desktop (through the MCP server) and,
 * when ANTHROPIC_API_KEY is set, by the in-app agent (through the Claude API). The tool-call
 * log also holds the mock-interview tool calls (Phase 4, see interview.ts).
 */
import { z } from 'zod';
import { SearchSourceSchema } from './search.js';
import { SyncRunSchema } from './sync.js';

/** Who called a tool: Claude Code / Desktop over MCP, or the in-app agent over the Claude API. */
export const AgentSourceSchema = z.enum(['mcp', 'claude-api']);
/** mcp or claude-api. */
export type AgentSource = z.infer<typeof AgentSourceSchema>;

/**
 * One tool call, as shown in the activity feed.
 * Example: { tool: "search_notes", args: { query: "consistent hashing" },
 *            resultSummary: "8 results, top: Consistency in System Design", latencyMs: 92 }
 */
export const AgentEventSchema = z.object({
  id: z.number().int(),
  /** One MCP connection, or one question asked in the web app. */
  sessionId: z.string(),
  /** The program that called, e.g. "claude-code", "claude-ai" (Desktop) or "preppilot-web". */
  client: z.string().nullable(),
  source: AgentSourceSchema,
  /** The tool's name, e.g. "search_notes" or "record_answer". */
  tool: z.string(),
  args: z.record(z.string(), z.unknown()),
  resultSummary: z.string().nullable(),
  status: z.enum(['ok', 'error']),
  error: z.string().nullable(),
  latencyMs: z.number().int().nonnegative(),
  createdAt: z.iso.datetime({ offset: true }),
});
/** One tool call in the activity feed (see AgentEventSchema). */
export type AgentEvent = z.infer<typeof AgentEventSchema>;

/** GET /chunks/:id — one chunk in full, with its neighbours so a reader can continue. */
export const ChunkResponseSchema = z.object({
  chunkId: z.number().int(),
  headingPath: z.array(z.string()),
  content: z.string(),
  source: SearchSourceSchema,
  lines: z.object({ start: z.number().int(), end: z.number().int() }),
  previousChunkId: z.number().int().nullable(),
  nextChunkId: z.number().int().nullable(),
});
/** One chunk in full (see ChunkResponseSchema). */
export type ChunkResponse = z.infer<typeof ChunkResponseSchema>;

/**
 * GET /topics — what the notes cover, so Claude can look before it searches.
 * Example: { repo: "Some-Important-Concepts", sections: [{ title: "Some Important Concepts",
 *            chunks: 29, subsections: ["Bloom Filter", "Indexing, B-Trees and B+ Trees"] }] }
 */
export const TopicsResponseSchema = z.object({
  repos: z.array(
    z.object({
      repo: z.string(),
      description: z.string().nullable(),
      topics: z.array(z.string()),
      chunks: z.number().int().nonnegative(),
      sections: z.array(
        z.object({
          title: z.string(),
          chunks: z.number().int().nonnegative(),
          subsections: z.array(z.string()),
        }),
      ),
    }),
  ),
  videos: z.number().int().nonnegative(),
});
/** What the notes cover (see TopicsResponseSchema). */
export type TopicsResponse = z.infer<typeof TopicsResponseSchema>;

/** GET /changes?since=2026-11-25 — notes added or changed since a date, and the syncs that did it. */
export const ChangesResponseSchema = z.object({
  since: z.iso.datetime({ offset: true }),
  documents: z.array(
    z.object({
      repo: z.string(),
      path: z.string(),
      title: z.string(),
      updatedAt: z.iso.datetime({ offset: true }),
      url: z.string().nullable(),
    }),
  ),
  syncRuns: z.array(SyncRunSchema),
});
/** Notes edited since a date (see ChangesResponseSchema). */
export type ChangesResponse = z.infer<typeof ChangesResponseSchema>;

/** GET /ask/status — whether the in-app agent can be used (it needs ANTHROPIC_API_KEY). */
export const AskStatusSchema = z.object({
  available: z.boolean(),
  /** e.g. "claude-opus-5-5"; null when not available. */
  model: z.string().nullable(),
  /** Why it is not available, in plain words. */
  reason: z.string().nullable(),
});
/** Whether the in-app agent is available (see AskStatusSchema). */
export type AskStatus = z.infer<typeof AskStatusSchema>;

/** POST /ask body. */
export const AskRequestSchema = z.object({
  question: z.string().trim().min(1, 'Type a question').max(2000),
});
/** Example: { question: "What do my notes say about consistent hashing?" }. */
export type AskRequest = z.infer<typeof AskRequestSchema>;

/** POST /ask answer: the text (markdown, with links to the notes) and what it took to get it. */
export const AskResponseSchema = z.object({
  answer: z.string(),
  sessionId: z.string(),
  model: z.string(),
  /** end_turn = finished; refusal = Claude declined; tool_use = stopped at the step limit. */
  stopReason: z.string().nullable(),
  toolCalls: z.number().int().nonnegative(),
  usage: z.object({ inputTokens: z.number().int(), outputTokens: z.number().int() }),
});
/** The in-app agent's answer (see AskResponseSchema). */
export type AskResponse = z.infer<typeof AskResponseSchema>;
