/**
 * The shape of a PrepPilot tool: defined ONCE, used by both ways Claude can reach the notes.
 *
 *   MCP server (Claude Code / Desktop)  -> registers each tool with the MCP SDK
 *   In-app agent (Claude API)           -> turns each tool into a Tool Runner tool
 *
 * There are two sets: the note tools (note-tools.ts, read-only) and the interview tools
 * (interview/interview-tools.ts, which store questions, answers and scores).
 *
 * Example: search_notes has a name, a description telling Claude when to use it, a Zod
 * schema for its input ({ query, mode?, repo?, kind?, limit? }) and a run() that calls
 * SearchService and formats the results as text for Claude.
 */
import type { z } from 'zod';

/** What a tool returns: text for Claude to read, and a one-line summary for the activity feed. */
export interface ToolOutput {
  /** Markdown read by Claude, e.g. a numbered list of results with their GitHub links. */
  text: string;
  /** Shown in the activity feed, e.g. "8 results, top: Bloom Filter > Key Properties". */
  summary: string;
}

/** One tool. `Input` is the Zod object schema of its arguments. */
export interface AgentTool<Input extends z.ZodObject = z.ZodObject> {
  /** snake_case name Claude calls it by, e.g. "search_notes". */
  name: string;
  /** Human title shown by MCP clients, e.g. "Search notes". */
  title: string;
  /** Tells Claude what the tool does and when to use it. */
  description: string;
  inputSchema: Input;
  /**
   * true for tools that store data (the interview tools); MCP clients are told which tools only
   * read. Leave it out for read-only tools.
   */
  writes?: boolean;
  /** Runs the tool. `context` says who called (e.g. start_session stores the connection). */
  run(input: z.infer<Input>, context: CallContext): Promise<ToolOutput>;
}

/** Who is calling a tool; stored with every call in agent_events. */
export interface CallContext {
  /** One MCP connection, or one question asked in the web app. */
  sessionId: string;
  /** e.g. "claude-code" (from the MCP handshake) or "preppilot-web". */
  client: string | null;
  source: 'mcp' | 'claude-api';
}
