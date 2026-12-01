/** TEST: the in-app agent on the Claude API, with the SDK client replaced by a scripted fake. */
import { Logger } from '@nestjs/common';
import { z } from 'zod';
import { FakeAnthropic } from '../../test/fake-anthropic';
import type { AgentTool, CallContext } from '../agent-tools/agent-tool';
import { testEnv } from '../testing/test-env';
import { AnthropicProvider, MAX_STEPS } from './anthropic.provider';
import { LlmUnavailableError } from './llm.provider';

/** A stand-in for `search_notes` that always returns the same result. */
const searchTool: AgentTool = {
  name: 'search_notes',
  title: 'Search notes',
  description: 'Search the notes',
  inputSchema: z.object({ query: z.string() }),
  run: () =>
    Promise.resolve({ text: '1. Bloom Filter — https://github.com/x', summary: '1 result' }),
};
/** Who the tests' tool calls come from. */
const CONTEXT: CallContext = { sessionId: 's1', client: 'preppilot-web', source: 'claude-api' };
/** A fake API key that turns the provider on (it never reaches a real server). */
const KEY = 'sk-ant-test-secret';

describe('AnthropicProvider', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is unavailable without an API key, and explains MCP instead', async () => {
    const provider = new AnthropicProvider(testEnv(), null);

    const status = provider.status();
    expect(status.available).toBe(false);
    expect(status.model).toBeNull();
    expect(status.reason).toContain('ANTHROPIC_API_KEY');
    await expect(
      provider.answer('q', [searchTool], () => Promise.resolve('')),
    ).rejects.toBeInstanceOf(LlmUnavailableError);
  });

  it('runs the tool loop with the configured model, effort, step limit and fallbacks', async () => {
    const fake = new FakeAnthropic([{ tool: 'search_notes', input: { query: 'bloom filter' } }]);
    const provider = new AnthropicProvider(
      testEnv({ ANTHROPIC_API_KEY: KEY, ANTHROPIC_EFFORT: 'high' }),
      fake.asClient(),
    );
    const runTool = jest.fn((tool: AgentTool, input: unknown) =>
      tool.run(input as never, CONTEXT).then((o) => o.text),
    );

    const answer = await provider.answer('How do bloom filters work?', [searchTool], runTool);

    expect(fake.calls[0]).toMatchObject({
      model: 'claude-opus-5-5',
      output_config: { effort: 'high' },
      max_iterations: MAX_STEPS,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      messages: [{ role: 'user', content: 'How do bloom filters work?' }],
    });
    expect(runTool).toHaveBeenCalledWith(searchTool, { query: 'bloom filter' });
    expect(answer).toEqual({
      text: 'From your notes:\n1. Bloom Filter — https://github.com/x',
      model: 'claude-opus-5-5',
      stopReason: 'end_turn',
      inputTokens: 400,
      outputTokens: 100,
    });
  });

  it('says so plainly when Claude declines or hits the step limit', async () => {
    const declined = new FakeAnthropic([], { stopReason: 'refusal', answer: () => '' });
    const capped = new FakeAnthropic([], {
      stopReason: 'tool_use',
      answer: () => 'Partial answer',
    });
    const env = testEnv({ ANTHROPIC_API_KEY: KEY });

    expect(
      (await new AnthropicProvider(env, declined.asClient()).answer('q', [], jest.fn())).text,
    ).toBe('Claude declined to answer this question.');
    expect(
      (await new AnthropicProvider(env, capped.asClient()).answer('q', [], jest.fn())).text,
    ).toMatch(/^Partial answer\n\n_\(Stopped after 8 rounds/);
  });

  it('never writes the API key to the logs', async () => {
    const logged: unknown[] = [];
    jest.spyOn(Logger.prototype, 'log').mockImplementation((message: unknown) => {
      logged.push(message);
    });
    const fake = new FakeAnthropic([{ tool: 'search_notes', input: { query: 'x' } }]);
    await new AnthropicProvider(testEnv({ ANTHROPIC_API_KEY: KEY }), fake.asClient()).answer(
      'q',
      [searchTool],
      (tool, input) => tool.run(input as never, CONTEXT).then((o) => o.text),
    );

    expect(logged.length).toBeGreaterThan(0);
    expect(JSON.stringify(logged)).not.toContain(KEY);
  });
});
