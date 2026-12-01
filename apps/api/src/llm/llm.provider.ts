/**
 * The CONTRACT for any in-app LLM (the rule in CLAUDE.md): something that answers a question
 * by calling PrepPilot's tools.
 *
 * Today: AnthropicProvider (Claude API, only when ANTHROPIC_API_KEY is set). Another model
 * (e.g. a local one) would be one more class behind the same interface.
 * Without a key, the Ask page explains how to use Claude Code / Desktop through MCP instead.
 */
import type { AskStatus } from '@preppilot/shared';
import type { AgentTool } from '../agent-tools/agent-tool';

/** Injection token for the active LlmProvider. */
export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

/** Runs one tool for the model and returns the text the model should read. */
export type RunTool = (tool: AgentTool, input: unknown) => Promise<string>;

/** What the model produced for one question. */
export interface LlmAnswer {
  /** Markdown answer, with links to the notes it used. */
  text: string;
  model: string;
  /** end_turn (finished), refusal (declined), tool_use (stopped at the step limit), ... */
  stopReason: string | null;
  inputTokens: number;
  outputTokens: number;
}

/** Any model that can answer a question using tools. */
export interface LlmProvider {
  /** Whether it can be used, which model, and if not, why (shown on the Ask page). */
  status(): AskStatus;
  /** Answers `question`, calling tools through `runTool` as often as it needs. */
  answer(question: string, tools: AgentTool[], runTool: RunTool): Promise<LlmAnswer>;
}

/** Thrown when the provider cannot be used (e.g. no API key); becomes a 503. */
export class LlmUnavailableError extends Error {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'LlmUnavailableError';
}
