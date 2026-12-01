/**
 * The in-app agent's endpoints.
 *
 *   GET  /ask/status            -> { available: false, reason: "No ANTHROPIC_API_KEY ..." } without a key
 *   POST /ask { question }      -> the answer (503 without a key; 400 for an empty question)
 *
 * Claude API problems become clear HTTP errors: a rejected key -> 502 with an explanation,
 * rate limited -> 429, other API failures -> 502.
 */
import Anthropic from '@anthropic-ai/sdk';
import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AskRequestSchema, type AskResponse, type AskStatus } from '@preppilot/shared';
import { z } from 'zod';
import { LlmUnavailableError } from '../llm/llm.provider';
import { AskService } from './ask.service';

/** Serves GET /ask/status and POST /ask. */
@Controller('ask')
export class AskController {
  constructor(private readonly ask: AskService) {}

  /** Whether the in-app agent is available, and if not, why. */
  @Get('status')
  status(): AskStatus {
    return this.ask.status();
  }

  /** Validates the question, asks the agent, and maps failures to HTTP errors. */
  @Post()
  @HttpCode(HttpStatus.OK)
  async question(@Body() body: unknown): Promise<AskResponse> {
    const parsed = AskRequestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(z.prettifyError(parsed.error));
    try {
      return await this.ask.ask(parsed.data.question);
    } catch (error) {
      throw toHttpError(error);
    }
  }
}

/** Most specific first: our own "not configured", then the Claude API's typed errors. */
function toHttpError(error: unknown): unknown {
  if (error instanceof LlmUnavailableError) return new ServiceUnavailableException(error.message);
  if (error instanceof Anthropic.AuthenticationError) {
    return new BadGatewayException(
      'The Claude API rejected ANTHROPIC_API_KEY. Check the key in .env.',
    );
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new HttpException(
      'The Claude API is rate limiting requests. Try again shortly.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  if (error instanceof Anthropic.APIError) {
    return new BadGatewayException(
      `The Claude API returned an error (${String(error.status ?? 'no status')}).`,
    );
  }
  return error;
}
