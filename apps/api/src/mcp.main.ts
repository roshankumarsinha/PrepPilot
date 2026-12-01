/**
 * ENTRY POINT 4: the MCP server for Claude Code and Claude Desktop (Phase 3).
 *
 * Claude starts this as a separate process and talks to it over stdin/stdout (stdio):
 *   node apps/api/dist/mcp.main.js
 * Run `pnpm build` first. Registration: `.mcp.json` at the repo root (Claude Code) or
 * claude_desktop_config.json (Claude Desktop); see the README.
 *
 * It offers the note tools, the mock-interview tools and the `mock-interview` prompt (shown in
 * Claude Code as /mcp__preppilot__mock-interview).
 *
 * It shares nothing in memory with the API server: it reads the same Postgres, writes every
 * tool call to agent_events, and announces it with NOTIFY so the web app shows it live.
 * All logs go to stderr, because stdout carries the protocol.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NoteTools } from './agent-tools/note-tools';
import { ToolCallRecorder } from './agent-tools/tool-call-recorder';
import { InterviewService } from './interview/interview.service';
import { InterviewTools } from './interview/interview-tools';
import { mockInterviewMcpPrompt } from './interview/mock-interview-prompt';
import { createMcpServer } from './mcp/create-mcp-server';
import { McpModule } from './mcp/mcp.module';
import { StderrLogger } from './mcp/stderr-logger';

/** Starts Nest without HTTP, builds the MCP server and connects it to stdin/stdout. */
async function main(): Promise<void> {
  // Every Nest log line, including the startup ones, goes to stderr from here on.
  Logger.overrideLogger(new StderrLogger());
  const app = await NestFactory.createApplicationContext(McpModule);
  app.enableShutdownHooks();

  const server = createMcpServer(
    [...app.get(NoteTools).all(), ...app.get(InterviewTools).all()],
    app.get(ToolCallRecorder),
    [mockInterviewMcpPrompt(app.get(InterviewService))],
  );
  await server.connect(new StdioServerTransport());

  // When Claude closes the connection, close the database pool and exit cleanly.
  server.server.onclose = () => {
    void app.close().then(() => process.exit(0));
  };
}

main().catch((error: unknown) => {
  process.stderr.write(`PrepPilot MCP server failed to start: ${(error as Error).message}\n`);
  process.exit(1);
});
