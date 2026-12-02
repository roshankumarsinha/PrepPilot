/**
 * TEST HELPER: a complete, valid settings object for unit tests.
 *
 * Why: tests should not depend on your .env. Override only what a test cares about.
 * Example: testEnv({ OLLAMA_URL: 'http://ollama:11434/' })
 */
import type { Env } from '../config/env';

/** A complete, valid Env for unit tests; override only what a test cares about. */
export function testEnv(overrides: Partial<Env> = {}): Env {
  return {
    NODE_ENV: 'test',
    PORT: 3000,
    DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
    OLLAMA_URL: 'http://localhost:11434',
    EMBED_MODEL: 'nomic-embed-text',
    REPOS_CONFIG: '/tmp/preppilot/repos.yaml',
    DATA_DIR: '/tmp/preppilot/data/repos',
    EVALS_CONFIG: '/tmp/preppilot/evals.yaml',
    SYNC_SCHEDULE_ENABLED: false,
    SYNC_CRON: '*/15 * * * *',
    ANTHROPIC_API_KEY: undefined,
    ANTHROPIC_MODEL: 'claude-opus-5-5',
    ANTHROPIC_EFFORT: 'medium',
    ...overrides,
  };
}
