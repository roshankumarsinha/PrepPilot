/**
 * Builds the PrepPilot MCP server: the four note tools, registered with the official MCP SDK.
 *
 * Each tool call goes through ToolCallRecorder, so it is stored in agent_events and shown
 * live in the web app. Errors come back to Claude as a readable tool error (isError: true)
 * instead of crashing the connection.
 *
 * Example (what Claude Code sees): tools/list -> search_notes, get_chunk, list_topics,
 * get_changes_since; tools/call search_notes { query: "consistent hashing" } -> text results.
 */
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { AgentTool } from '../agent-tools/agent-tool';
import type { ToolCallRecorder } from '../agent-tools/tool-call-recorder';

/** Name and version this server reports to MCP clients. */
export const MCP_SERVER_INFO = { name: 'preppilot', version: '0.3.0' };

/** Short instructions MCP clients may show to Claude when the server connects. */
const INSTRUCTIONS =
  "PrepPilot gives access to the user's own interview-prep notes. For any question about what the notes " +
  'say, call search_notes first, read the most relevant chunks with get_chunk, and cite the GitHub links ' +
  'from the results in your answer. Use list_topics to see what is covered.';

/** A new MCP server with every tool registered; one session id per server (connection). */
export function createMcpServer(tools: AgentTool[], recorder: ToolCallRecorder): McpServer {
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
        annotations: { readOnlyHint: true, openWorldHint: false },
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
  return server;
}
