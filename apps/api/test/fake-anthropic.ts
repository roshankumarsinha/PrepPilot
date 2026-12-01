/**
 * TEST HELPER: a stand-in for the Anthropic SDK client, so the in-app agent can be tested
 * without an API key, network or cost.
 *
 * Its `beta.messages.toolRunner(params)` behaves like the SDK's Tool Runner for a scripted
 * conversation: for each planned tool call it runs the real tool from `params.tools` (the
 * same way the SDK does: parse the input, then run), and finally "answers" with text built
 * from what the tools returned. It records the params it was called with.
 */
import type Anthropic from '@anthropic-ai/sdk';

/** One tool call the fake model "decides" to make. */
export interface PlannedCall {
  tool: string;
  input: Record<string, unknown>;
}

/** What the fake needs from a Tool Runner tool: its name, input parser and run(). */
interface RunnableToolLike {
  name: string;
  parse: (input: unknown) => unknown;
  run: (input: unknown) => Promise<unknown>;
}

/** Scripted stand-in for the Anthropic client (see the header). */
export class FakeAnthropic {
  /** The params of every toolRunner(...) call, for assertions. */
  readonly calls: Record<string, unknown>[] = [];
  /** What each tool returned, in order. */
  readonly toolResults: string[] = [];

  constructor(
    private readonly plan: PlannedCall[],
    private readonly finish: { stopReason: string; answer: (results: string[]) => string } = {
      stopReason: 'end_turn',
      answer: (results) => `From your notes:\n${results.join('\n')}`,
    },
  ) {}

  /** Mirrors `client.beta.messages.toolRunner(params)` of the real SDK. */
  readonly beta = {
    messages: {
      toolRunner: (params: Record<string, unknown>) => {
        this.calls.push(params);
        return this.run(params);
      },
    },
  };

  /** The fake client typed as the real one, for overrideProvider(...).useValue(...). */
  asClient(): Anthropic {
    return this as unknown as Anthropic;
  }

  /** Plays the script: runs each planned tool call, then yields the final answer. */
  private async *run(
    params: Record<string, unknown>,
  ): AsyncGenerator<Partial<Anthropic.Beta.BetaMessage>> {
    const tools = params.tools as RunnableToolLike[];
    for (const call of this.plan) {
      const tool = tools.find((t) => t.name === call.tool);
      if (!tool) throw new Error(`Fake model asked for unknown tool ${call.tool}`);
      let result: string;
      try {
        result = String(await tool.run(tool.parse(call.input)));
      } catch (error) {
        result = `Error: ${(error as Error).message}`;
      }
      this.toolResults.push(result);
      yield message('tool_use', '', 100, 20);
    }
    yield message(this.finish.stopReason, this.finish.answer(this.toolResults), 300, 80);
  }
}

/** A minimal model message with a stop reason, text and token usage. */
function message(
  stopReason: string,
  text: string,
  inputTokens: number,
  outputTokens: number,
): Partial<Anthropic.Beta.BetaMessage> {
  return {
    model: 'claude-opus-5-5',
    stop_reason: stopReason as Anthropic.Beta.BetaMessage['stop_reason'],
    content: text ? [{ type: 'text', text, citations: null }] : [],
    usage: { input_tokens: inputTokens, output_tokens: outputTokens } as Anthropic.Beta.BetaUsage,
  };
}
