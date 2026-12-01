/** TEST: how the web app reads API answers and errors. */
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { jsonResponse } from '../test/fixtures';
import { ApiError, getJson, postJson } from './client';

/** A tiny schema the fake API answers must match. */
const Schema = z.object({ ok: z.boolean() });

describe('API client', () => {
  it('returns the checked body', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ ok: true }));
    await expect(getJson('/x', Schema)).resolves.toEqual({ ok: true });
  });

  it("uses the API's own error message (e.g. 409 while a sync runs)", async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ statusCode: 409, message: 'A sync is already running' }, 409),
    );
    await expect(postJson('/sync', Schema)).rejects.toEqual(
      new ApiError('A sync is already running', 409),
    );
  });

  it('explains when the API is not running', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    const error = await getJson('/x', Schema).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(0);
    expect((error as ApiError).message).toContain('pnpm dev');
  });

  it('rejects an answer with the wrong shape', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ ok: 'yes' }));
    await expect(getJson('/x', Schema)).rejects.toThrow('Unexpected answer from the API for /x');
  });
});
