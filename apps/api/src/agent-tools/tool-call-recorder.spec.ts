/** TEST: every tool call is recorded and announced, and failures reach Claude as readable errors. */
import { Logger } from '@nestjs/common';
import type { AgentEvent } from '@preppilot/shared';
import { z } from 'zod';
import type { EventPublisher } from '../events/event-publisher';
import type { AgentEventsRepository, NewAgentEvent } from './agent-events.repository';
import type { AgentTool, CallContext } from './agent-tool';
import { ToolInputError } from './note-tools';
import { ToolCallError, ToolCallRecorder } from './tool-call-recorder';

/** Who is calling: one Claude Code session over MCP. */
const context: CallContext = { sessionId: 's1', client: 'claude-code', source: 'mcp' };
/** Builds a fake `search_notes` tool whose `run` each test chooses. */
const tool = (run: AgentTool['run']): AgentTool => ({
  name: 'search_notes',
  title: 'Search notes',
  description: 'test',
  inputSchema: z.object({ query: z.string() }),
  run,
});

/** A recorder with a fake database and publisher that remember what they were given. */
function setup() {
  const inserted: NewAgentEvent[] = [];
  const published: unknown[] = [];
  const events = {
    insert: jest.fn((event: NewAgentEvent) => {
      inserted.push(event);
      const stored: AgentEvent = { ...event, id: 1, createdAt: '2026-11-30T10:00:00.000Z' };
      return Promise.resolve(stored);
    }),
  } as unknown as AgentEventsRepository;
  const publisher = {
    publish: jest.fn((event: unknown) => {
      published.push(event);
      return Promise.resolve();
    }),
  } as unknown as EventPublisher;
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  return { recorder: new ToolCallRecorder(events, publisher), inserted, published, events };
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('ToolCallRecorder', () => {
  it('runs the tool, records it as ok and announces it', async () => {
    const { recorder, inserted, published } = setup();
    const output = await recorder.call(
      context,
      tool(() => Promise.resolve({ text: 'results', summary: '3 results' })),
      { query: 'bloom' },
    );

    expect(output.text).toBe('results');
    expect(inserted[0]).toMatchObject({
      sessionId: 's1',
      client: 'claude-code',
      source: 'mcp',
      tool: 'search_notes',
      args: { query: 'bloom' },
      resultSummary: '3 results',
      status: 'ok',
      error: null,
    });
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({
      type: 'agent.tool_called',
      event: { tool: 'search_notes' },
    });
  });

  it('records a failing tool as an error and throws a message Claude can read', async () => {
    const { recorder, inserted } = setup();
    const failing = tool(() => Promise.reject(new ToolInputError('Cannot read the date "soon"')));

    await expect(recorder.call(context, failing, { query: 'x' })).rejects.toEqual(
      new ToolCallError('Cannot read the date "soon"'),
    );
    expect(inserted[0]).toMatchObject({
      status: 'error',
      error: 'Cannot read the date "soon"',
      resultSummary: null,
    });
  });

  it('rejects invalid input without running the tool', async () => {
    const { recorder, inserted } = setup();
    const run = jest.fn();

    await expect(recorder.call(context, tool(run), { query: 42 })).rejects.toBeInstanceOf(
      ToolCallError,
    );
    expect(run).not.toHaveBeenCalled();
    expect(inserted[0]?.error).toMatch(/Invalid input for search_notes/);
  });

  it('still returns the result when recording fails', async () => {
    const { recorder, events } = setup();
    (events.insert as jest.Mock).mockRejectedValue(new Error('database down'));

    await expect(
      recorder.call(
        context,
        tool(() => Promise.resolve({ text: 'ok', summary: 's' })),
        { query: 'x' },
      ),
    ).resolves.toEqual({ text: 'ok', summary: 's' });
  });
});
