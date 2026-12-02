/**
 * TEST: checks that .env values are validated and defaults are applied.
 */
import { parseEnv } from './env';

/** A valid database URL, so each test only sets what it is about. */
const DATABASE_URL = 'postgres://user:pass@localhost:5432/db';
/** A pretend project root that relative paths are resolved against. */
const ROOT = '/work/preppilot';

describe('parseEnv', () => {
  it('applies defaults and resolves paths against the project root', () => {
    expect(parseEnv({ DATABASE_URL }, ROOT)).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      DATABASE_URL,
      OLLAMA_URL: 'http://localhost:11434',
      EMBED_MODEL: 'nomic-embed-text',
      REPOS_CONFIG: '/work/preppilot/repos.yaml',
      DATA_DIR: '/work/preppilot/data/repos',
      EVALS_CONFIG: '/work/preppilot/evals.yaml',
      SYNC_SCHEDULE_ENABLED: true,
      SYNC_CRON: '*/15 * * * *',
      ANTHROPIC_API_KEY: undefined,
      ANTHROPIC_MODEL: 'claude-opus-5-5',
      ANTHROPIC_EFFORT: 'medium',
    });
  });

  it('keeps absolute paths as they are', () => {
    expect(parseEnv({ DATABASE_URL, DATA_DIR: '/tmp/repos' }, ROOT).DATA_DIR).toBe('/tmp/repos');
  });

  it('coerces PORT and SYNC_SCHEDULE_ENABLED from strings', () => {
    const env = parseEnv({ DATABASE_URL, PORT: '4000', SYNC_SCHEDULE_ENABLED: 'false' }, ROOT);
    expect(env.PORT).toBe(4000);
    expect(env.SYNC_SCHEDULE_ENABLED).toBe(false);
  });

  it('treats an empty ANTHROPIC_API_KEY as not set', () => {
    expect(
      parseEnv({ DATABASE_URL, ANTHROPIC_API_KEY: '' }, ROOT).ANTHROPIC_API_KEY,
    ).toBeUndefined();
  });

  it('never repeats the API key in a configuration error', () => {
    const secret = 'sk-ant-secret-value';
    try {
      parseEnv({ ANTHROPIC_API_KEY: secret, ANTHROPIC_EFFORT: 'extreme' }, ROOT);
      throw new Error('expected parseEnv to fail');
    } catch (error) {
      expect((error as Error).message).toMatch(/ANTHROPIC_EFFORT/);
      expect((error as Error).message).not.toContain(secret);
    }
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => parseEnv({}, ROOT)).toThrow(/DATABASE_URL/);
  });

  it('rejects a non-Postgres DATABASE_URL', () => {
    expect(() => parseEnv({ DATABASE_URL: 'mysql://localhost/db' }, ROOT)).toThrow(/DATABASE_URL/);
  });

  it('rejects an out-of-range PORT', () => {
    expect(() => parseEnv({ DATABASE_URL, PORT: '70000' }, ROOT)).toThrow(/PORT/);
  });

  it('rejects an OLLAMA_URL that is not http(s)', () => {
    expect(() => parseEnv({ DATABASE_URL, OLLAMA_URL: 'ftp://x' }, ROOT)).toThrow(/OLLAMA_URL/);
  });
});
