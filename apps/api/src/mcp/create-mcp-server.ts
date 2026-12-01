/**
 * Builds the PrepPilot MCP server: the note tools and the interview tools, plus the prompts
 * (e.g. mock-interview), registered with the official MCP SDK.
 *
 * Each tool call goes through ToolCallRecorder, so it is stored in agent_events and shown
 * live in the web app. Errors come back to Claude as a readable tool error (isError: true)
 * instead of crashing the connection.
 *
 * Example (what Claude Code sees): tools/list -> search_notes, get_chunk, ..., start_session,
 * next_question, ...; tools/call search_notes { query: "consistent hashing" } -> text results;
 * prompts/get mock-interview { roundType: "lld" } -> the interview instructions, which Claude
 * Code offers as the slash command /mcp__preppilot__mock-interview.
 */
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult, GetPromptResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { AgentTool } from '../agent-tools/agent-tool';
import type { ToolCallRecorder } from '../agent-tools/tool-call-recorder';

/** Name and version this server reports to MCP clients. */
export const MCP_SERVER_INFO = { name: 'preppilot', version: '0.4.0' };

/** Short instructions MCP clients may show to Claude when the server connects. */
const INSTRUCTIONS =
  "PrepPilot gives access to the user's own interview-prep notes. For any question about what the notes " +
  'say, call search_notes first, read the most relevant chunks with get_chunk, and cite the GitHub links ' +
  'from the results in your answer. Use list_topics to see what is covered. For a mock interview, use the ' +
  'mock-interview prompt or start_session, and ask one question at a time.';

/**
 * A prompt template the client can offer as a slash command. Its arguments are optional text
 * fields (MCP prompt arguments are always strings).
 */
export interface McpPrompt {
  /** e.g. "mock-interview". */
  name: string;
  title: string;
  description: string;
  /** Argument name -> what to type, e.g. { roundType: "Round, e.g. lld" }. */
  args: Record<string, string>;
  /** The prompt text for the given arguments. */
  build(args: Record<string, string | undefined>): Promise<string>;
}

/** A new MCP server with every tool and prompt registered; one session id per server (connection). */
export function createMcpServer(
  tools: AgentTool[],
  recorder: ToolCallRecorder,
  prompts: McpPrompt[] = [],
): McpServer {
  const server = new McpServer(MCP_SERVER_INFO, { instructions: INSTRUCTIONS });
  // One session per connection: every call from this client shares it in the activity feed.
  const sessionId = randomUUID();

  for (const tool of tools) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        // Tells clients which tools only read; the interview tools write but never delete.
        annotations: tool.writes
          ? { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
          : { readOnlyHint: true, openWorldHint: false },
      },
      async (args: unknown): Promise<CallToolResult> => {
        // The client's own name from the MCP handshake, e.g. "claude-code".
        const client = server.server.getClientVersion()?.name ?? null;
        try {
          const output = await recorder.call({ sessionId, client, source: 'mcp' }, tool, args);
          return { content: [{ type: 'text', text: output.text }] };
        } catch (error) {
          return { isError: true, content: [{ type: 'text', text: (error as Error).message }] };
        }
      },
    );
  }

  for (const prompt of prompts) {
    const argsSchema = Object.fromEntries(
      Object.entries(prompt.args).map(([name, description]) => [
        name,
        z.string().optional().describe(description),
      ]),
    );
    server.registerPrompt(
      prompt.name,
      { title: prompt.title, description: prompt.description, argsSchema },
      async (args: Record<string, string | undefined>): Promise<GetPromptResult> => ({
        messages: [{ role: 'user', content: { type: 'text', text: await prompt.build(args) } }],
      }),
    );
  }
  return server;
}
