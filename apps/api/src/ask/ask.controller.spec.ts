/** TEST: /ask turns "not configured" and Claude API failures into clear HTTP errors. */
import Anthropic from '@anthropic-ai/sdk';
import { HttpStatus, type HttpException } from '@nestjs/common';
import { LlmUnavailableError } from '../llm/llm.provider';
import { AskController } from './ask.controller';
import type { AskService } from './ask.service';

/** An AskController whose service always fails with `error`. */
function controllerThrowing(error: unknown) {
  const service = {
    ask: jest.fn().mockRejectedValue(error),
    status: jest.fn(),
  } as unknown as AskService;
  return new AskController(service);
}

/** The HTTP status and message the controller turns `error` into. */
async function statusOf(error: unknown): Promise<{ status: number; message: string }> {
  try {
    await controllerThrowing(error).question({ question: 'q' });
  } catch (thrown) {
    const http = thrown as HttpException;
    return { status: http.getStatus(), message: http.message };
  }
  throw new Error('expected an error');
}

describe('AskController', () => {
  it('rejects an empty question', async () => {
    await expect(controllerThrowing(null).question({ question: '  ' })).rejects.toMatchObject({
      status: 400,
    });
  });

  it.each<[unknown, number, string]>([
    [
      new LlmUnavailableError('No ANTHROPIC_API_KEY in .env'),
      HttpStatus.SERVICE_UNAVAILABLE,
      'No ANTHROPIC_API_KEY',
    ],
    [
      new Anthropic.AuthenticationError(401, undefined, 'invalid x-api-key', new Headers()),
      HttpStatus.BAD_GATEWAY,
      'rejected ANTHROPIC_API_KEY',
    ],
    [
      new Anthropic.RateLimitError(429, undefined, 'slow down', new Headers()),
      HttpStatus.TOO_MANY_REQUESTS,
      'rate limiting',
    ],
    [
      new Anthropic.InternalServerError(500, undefined, 'oops', new Headers()),
      HttpStatus.BAD_GATEWAY,
      'returned an error (500)',
    ],
  ])('maps %s to HTTP %i', async (error, status, message) => {
    const result = await statusOf(error);
    expect(result.status).toBe(status);
    expect(result.message).toContain(message);
  });
});
