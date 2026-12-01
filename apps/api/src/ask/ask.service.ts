/**
 * The web app's "Ask" feature: answers a question with the in-app agent (Claude API), using
 * the four read-only note tools the MCP server also offers (not the interview tools, which
 * write data). Each question is one session in the activity feed.
 *
 * Example: ask("What do my notes say about consistent hashing?")
 *   -> search_notes, get_chunk (recorded, shown live) -> answer citing the notes' GitHub links
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { AskResponse, AskStatus } from '@preppilot/shared';
import type { CallContext } from '../agent-tools/agent-tool';
import { NoteTools } from '../agent-tools/note-tools';
import { ToolCallRecorder } from '../agent-tools/tool-call-recorder';
import { LLM_PROVIDER, type LlmProvider } from '../llm/llm.provider';

/** How the web app identifies itself in agent_events. */
const WEB_CLIENT = 'preppilot-web';

/** Answers web questions with the in-app agent (see the header). */
@Injectable()
export class AskService {
  constructor(
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    private readonly tools: NoteTools,
    private readonly recorder: ToolCallRecorder,
  ) {}

  /** The provider's status, for GET /ask/status. */
  status(): AskStatus {
    return this.llm.status();
  }

  /** Answers one question as its own session, counting and recording every tool call. */
  async ask(question: string): Promise<AskResponse> {
    const context: CallContext = {
      sessionId: randomUUID(),
      client: WEB_CLIENT,
      source: 'claude-api',
    };
    let toolCalls = 0;
    const answer = await this.llm.answer(question, this.tools.all(), async (tool, input) => {
      toolCalls += 1;
      return (await this.recorder.call(context, tool, input)).text;
    });
    return {
      answer: answer.text,
      sessionId: context.sessionId,
      model: answer.model,
      stopReason: answer.stopReason,
      toolCalls,
      usage: { inputTokens: answer.inputTokens, outputTokens: answer.outputTokens },
    };
  }
}
