/**
 * Calls the API's /health and checks the answer.
 *
 * Why check it: if the API returns something unexpected (e.g. an HTML error page),
 * the page shows a clear message instead of crashing.
 *
 * Example:
 *   200 {"status":"ok",...}       -> returned as-is
 *   503 {"status":"degraded",...} -> also returned (it is a valid report, not a crash)
 *   API not running               -> HealthRequestError "Could not reach the API..."
 */
import { HealthResponseSchema, type HealthResponse } from '@preppilot/shared';

/** The health check, through the Vite proxy (-> http://localhost:3000/health). */
export const HEALTH_URL = '/api/health';

/** Thrown when the API is unreachable or returns something that is not a health report. */
export class HealthRequestError extends Error {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'HealthRequestError';
}

/**
 * Calls `GET /health`. A 503 still carries a valid health report (status `degraded`),
 * so it resolves; only an unreachable API or an unexpected body rejects.
 */
export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  let response: Response;
  try {
    response = await fetch(HEALTH_URL, { signal, headers: { Accept: 'application/json' } });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new HealthRequestError('Could not reach the API. Is `pnpm dev` running?');
  }

  const body: unknown = await response.json().catch(() => undefined);
  const parsed = HealthResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new HealthRequestError(`Unexpected response from the API (HTTP ${response.status}).`);
  }
  return parsed.data;
}
