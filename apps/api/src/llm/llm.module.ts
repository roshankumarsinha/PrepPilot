/**
 * Chooses the in-app LLM: the Claude API when ANTHROPIC_API_KEY is in .env, otherwise none
 * (the provider then reports itself as unavailable and the Ask page explains MCP instead).
 */
import Anthropic from '@anthropic-ai/sdk';
import { Module } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { ANTHROPIC_CLIENT, AnthropicProvider } from './anthropic.provider';
import { LLM_PROVIDER } from './llm.provider';

/** Provides LLM_PROVIDER, backed by the Claude API client when a key is set. */
@Module({
  providers: [
    {
      provide: ANTHROPIC_CLIENT,
      inject: [ENV],
      // The key is passed explicitly: with no key in .env the agent stays off, even if other
      // Anthropic credentials exist on the machine.
      useFactory: (env: Env) =>
        env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) : null,
    },
    { provide: LLM_PROVIDER, useClass: AnthropicProvider },
  ],
  exports: [LLM_PROVIDER],
})
export class LlmModule {}
