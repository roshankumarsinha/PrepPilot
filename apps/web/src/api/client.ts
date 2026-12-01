/**
 * The one place the web app talks to the API.
 *
 * Every answer is checked against its shared Zod schema, so if the API ever sends
 * something unexpected, the page shows a clear error instead of breaking.
 *
 * Example:
 *   const repos = await getJson('/repos', RepoSummarySchema.array());
 *   // -> typed RepoSummary[]; throws ApiError if the API answers 4xx/5xx or the wrong shape
 */
import type { z } from 'zod';

/** All API calls go through Vite's proxy: /api/repos -> http://localhost:3000/repos */
export const API_BASE = '/api';

/** An API call that failed, with the reason in plain words and the HTTP status. */
export class ApiError extends Error {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'ApiError';
  constructor(
    message: string,
    /** HTTP status, or 0 when the API could not be reached at all. */
    readonly status: number,
  ) {
    super(message);
  }
}

/** GET an API path and check the answer. Example: getJson("/stats", IndexStatsSchema). */
export async function getJson<T>(
  path: string,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
): Promise<T> {
  return request(path, schema, { signal });
}

/**
 * POST to an API path (with an optional JSON body) and check the answer.
 * Example: postJson("/sync", SyncStartedSchema); postJson("/ask", AskResponseSchema, { question }).
 */
export async function postJson<T>(path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
  return request(
    path,
    schema,
    body === undefined ? { method: 'POST' } : { method: 'POST', body: JSON.stringify(body) },
  );
}

/** Sends the request and turns every failure into an ApiError with a readable message. */
async function request<T>(path: string, schema: z.ZodType<T>, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError('Could not reach the API. Is `pnpm dev` running?', 0);
  }

  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok)
    throw new ApiError(
      errorMessage(body) ?? `The API answered HTTP ${response.status}`,
      response.status,
    );

  const parsed = schema.safeParse(body);
  if (!parsed.success)
    throw new ApiError(`Unexpected answer from the API for ${path}`, response.status);
  return parsed.data;
}

/** NestJS errors look like { statusCode: 409, message: "A sync is already running" }. */
function errorMessage(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('message' in body)) return null;
  const { message } = body;
  if (typeof message === 'string') return message;
  if (Array.isArray(message)) return message.join(', ');
  return null;
}
