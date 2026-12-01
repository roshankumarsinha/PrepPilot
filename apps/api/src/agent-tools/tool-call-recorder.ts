/**
 * Runs a tool for Claude and records the call, whichever way Claude came in (MCP or API).
 *
 * For every call it:
 *   1. checks the input against the tool's schema (a second guard after the SDK's own check)
 *   2. runs the tool and measures how long it took
 *   3. stores the call in agent_events (ok or error, with a one-line summary)
 *   4. announces it with NOTIFY, so the web Activity page shows it within milliseconds
 *
 * A failing tool never crashes the caller: the error is recorded and re-thrown as a
 * ToolCallError whose message Claude can read and react to.
 *
 * Example: search_notes({ query: "consistent hashing" }) from Claude Code
 *   -> agent_events: claude-code · search_notes · "8 results, top: ..." · 92 ms · ok
 */
import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { EventPublisher } from '../events/event-publisher';
import { ChunkNotFoundError } from '../notes/notes.service';
import { AgentEventsRepository } from './agent-events.repository';
import type { AgentTool, CallContext, ToolOutput } from './agent-tool';
import { ToolInputError } from './note-tools';

/** A tool call that failed; `message` is written for Claude to read. */
export class ToolCallError extends Error {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'ToolCallError';
}

/** Runs and records tool calls (see the header). */
@Injectable()
export class ToolCallRecorder {
  /** Logs unexpected tool failures and calls that could not be recorded. */
  private readonly logger = new Logger(ToolCallRecorder.name);

  constructor(
    private readonly events: AgentEventsRepository,
    private readonly publisher: EventPublisher,
  ) {}

  /** Validates, runs, records and announces one tool call; returns its output or throws ToolCallError. */
  async call(context: CallContext, tool: AgentTool, rawInput: unknown): Promise<ToolOutput> {
    const startedAt = performance.now();
    const args = isRecord(rawInput) ? rawInput : {};
    let output: ToolOutput | null = null;
    let failure: string | null = null;

    const parsed = tool.inputSchema.safeParse(rawInput);
    if (!parsed.success) {
      failure = `Invalid input for ${tool.name}: ${z.prettifyError(parsed.error)}`;
    } else {
      try {
        output = await tool.run(parsed.data, context);
      } catch (error) {
        failure = describe(error);
        if (!(error instanceof ToolInputError) && !(error instanceof ChunkNotFoundError)) {
          this.logger.error(`${tool.name} failed: ${failure}`);
        }
      }
    }

    await this.record(context, tool.name, args, {
      latencyMs: Math.round(performance.now() - startedAt),
      summary: output?.summary ?? null,
      error: failure,
    });
    if (output === null) throw new ToolCallError(failure ?? 'The tool failed');
    return output;
  }

  /** Stores and announces one call. Never throws: logging must not break the tool. */
  private async record(
    context: CallContext,
    tool: string,
    args: Record<string, unknown>,
    result: { latencyMs: number; summary: string | null; error: string | null },
  ): Promise<void> {
    try {
      const event = await this.events.insert({
        sessionId: context.sessionId,
        client: context.client,
        source: context.source,
        tool,
        args,
        resultSummary: result.summary,
        status: result.error === null ? 'ok' : 'error',
        error: result.error,
        latencyMs: result.latencyMs,
      });
      await this.publisher.publish({ type: 'agent.tool_called', event });
    } catch (error) {
      this.logger.warn(`Could not record the ${tool} call: ${describe(error)}`);
    }
  }
}

/** Whether a value is a plain object (the tool's arguments are stored only if so). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The message of an error, or the value as text. */
function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
