/**
 * Reads settings from .env and checks them BEFORE the app starts.
 *
 * Why: a typo in .env (e.g. a wrong DATABASE_URL) should stop the app at startup
 * with a clear message, not cause a confusing error minutes later in a sync.
 *
 * Example: DATABASE_URL=mysql://x  ->  app refuses to start with
 *   "Invalid environment configuration: DATABASE_URL ..."
 * Example: DATA_DIR=data/repos  ->  becomes /Users/you/PrepPilot/data/repos
 */
import { isAbsolute, resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';
import { findProjectRoot } from '../common/project-root';

/**
 * Every setting the app reads from .env, with its type and default.
 * Example: PORT="4000" becomes the number 4000; a missing PORT becomes 3000.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),

  OLLAMA_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:11434'),
  EMBED_MODEL: z.string().min(1).default('nomic-embed-text'),

  /** Paths are relative to the monorepo root unless absolute. */
  REPOS_CONFIG: z.string().min(1).default('repos.yaml'),
  DATA_DIR: z.string().min(1).default('data/repos'),
  /** The eval questions with their expected answers (Phase 5). */
  EVALS_CONFIG: z.string().min(1).default('evals.yaml'),

  SYNC_SCHEDULE_ENABLED: z.stringbool().default(true),
  /** Cron expression for the automatic sync; every 15 minutes by default. */
  SYNC_CRON: z.string().min(1).default('*/15 * * * *'),

  /**
   * Optional. When set, the web app's Ask page answers questions through the Claude API.
   * Without it everything else still works, and Claude Code / Desktop use the MCP server.
   * An empty value (ANTHROPIC_API_KEY=) counts as not set. Never logged.
   */
  ANTHROPIC_API_KEY: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(1).optional()),
  /** Claude model for the in-app agent. */
  ANTHROPIC_MODEL: z.string().min(1).default('claude-opus-5-5'),
  /** How hard the in-app agent thinks: more effort is slower and uses more tokens. */
  ANTHROPIC_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('medium'),
});

/** The validated settings, with paths already made absolute. Inject it with `@Inject(ENV)`. */
export type Env = z.infer<typeof EnvSchema>;

/**
 * Parses and validates environment variables. Throws one readable error listing
 * every problem, so a misconfigured app fails at startup instead of on first use.
 * Relative paths are resolved against `projectRoot`.
 */
export function parseEnv(source: NodeJS.ProcessEnv, projectRoot = findProjectRoot()): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  const env = result.data;
  const toAbsolute = (path: string) => (isAbsolute(path) ? path : resolve(projectRoot, path));
  return {
    ...env,
    REPOS_CONFIG: toAbsolute(env.REPOS_CONFIG),
    DATA_DIR: toAbsolute(env.DATA_DIR),
    EVALS_CONFIG: toAbsolute(env.EVALS_CONFIG),
  };
}

/**
 * Loads the repo-root `.env` into `process.env` without overriding variables that are
 * already set, then validates.
 */
export function loadEnv(): Env {
  const root = findProjectRoot();
  loadDotenv({ path: resolve(root, '.env'), quiet: true });
  return parseEnv(process.env, root);
}
