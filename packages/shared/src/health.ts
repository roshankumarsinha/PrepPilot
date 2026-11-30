/**
 * The shape of the GET /health answer, as a Zod schema.
 *
 * Why Zod: it is both a TypeScript type (checked while coding) and a runtime check
 * (the web page verifies the API's answer really looks like this).
 *
 * Example:
 *   { status: "ok", db: { status: "up", latencyMs: 2 }, ollama: { status: "up", latencyMs: 25 },
 *     uptimeSeconds: 125, timestamp: "2026-11-28T10:00:00.000Z" }
 */
import { z } from 'zod';

/** Whether a dependency answered its health probe. */
export const DependencyStatusSchema = z.enum(['up', 'down']);
/** up or down. */
export type DependencyStatus = z.infer<typeof DependencyStatusSchema>;

/** `ok` when every dependency is up, `degraded` when at least one is down. */
export const HealthStatusSchema = z.enum(['ok', 'degraded']);
/** ok or degraded. */
export type HealthStatus = z.infer<typeof HealthStatusSchema>;

/** The result of checking one dependency (Postgres or Ollama). */
export const DependencyHealthSchema = z.object({
  status: DependencyStatusSchema,
  /** Round-trip time of the probe in milliseconds. */
  latencyMs: z.number().nonnegative(),
  /** Why the probe failed; only present when `status` is `down`. */
  error: z.string().optional(),
});
/** Example: { status: "down", latencyMs: 2000, error: "connect ECONNREFUSED" }. */
export type DependencyHealth = z.infer<typeof DependencyHealthSchema>;

/** Body returned by `GET /health`, for both 200 and 503 responses. */
export const HealthResponseSchema = z.object({
  status: HealthStatusSchema,
  db: DependencyHealthSchema,
  /** Ollama with the embedding model pulled; needed to sync notes. */
  ollama: DependencyHealthSchema,
  uptimeSeconds: z.number().nonnegative(),
  timestamp: z.iso.datetime(),
});
/** The /health answer (see the header example). */
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
