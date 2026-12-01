/**
 * END-TO-END TEST of the optional in-app agent (POST /ask) with a real database and git repo.
 * The Claude API is replaced by a scripted fake (test/fake-anthropic.ts), so no key, network
 * or cost is needed: the fake "decides" to call search_notes, and the real tool runs.
 */
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AskResponseSchema, AskStatusSchema } from '@preppilot/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ENV } from '../src/config/config.module';
import { loadEnv } from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { EMBEDDING_PROVIDER } from '../src/embeddings/embedding.provider';
import { ANTHROPIC_CLIENT } from '../src/llm/anthropic.provider';
import { SyncService } from '../src/sync/sync.service';
import { FakeAnthropic } from './fake-anthropic';
import { FakeEmbeddingProvider } from './fakes';
import { GitFixture } from './git-fixture';

/** The test notes repo's name. */
const REPO = 'ask-notes';
/** The test repo's README: one Bloom Filter section, long enough to be its own chunk. */
const notes = `# Concepts\n\n## Bloom Filter\n\n${'A bloom filter never gives false negatives but may give false positives. '.repeat(5)}\n`;

/** Starts the full API with the given Claude client (null = no API key). */
async function startApp(fixture: GitFixture, anthropic: FakeAnthropic | null) {
  const env = { ...loadEnv(), REPOS_CONFIG: fixture.writeConfig(REPO), DATA_DIR: fixture.dataDir };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENV)
    .useValue(env)
    .overrideProvider(EMBEDDING_PROVIDER)
    .useValue(new FakeEmbeddingProvider())
    .overrideProvider(ANTHROPIC_CLIENT)
    .useValue(anthropic?.asClient() ?? null)
    .compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  app.useLogger(false);
  await app.init();
  return app;
}

describe('Ask: the in-app agent (e2e)', () => {
  const fixture = new GitFixture();
  const anthropic = new FakeAnthropic([
    { tool: 'search_notes', input: { query: 'bloom filter false negatives' } },
  ]);
  let app: INestApplication<App>;

  beforeAll(async () => {
    fixture.write('concepts.md', notes).commit('notes');
    app = await startApp(fixture, anthropic);
    await app
      .get(DatabaseService)
      .db.execute(sql`truncate table repos, videos, agent_events restart identity cascade`);
    await app.get(SyncService).runNow({ trigger: 'cli', repo: REPO });
  });

  afterAll(async () => {
    await app.close();
    fixture.cleanup();
  });

  it('reports itself as available when a key is configured', async () => {
    const response = await request(app.getHttpServer()).get('/ask/status').expect(200);
    expect(AskStatusSchema.parse(response.body)).toEqual({
      available: true,
      model: 'claude-opus-5-5',
      reason: null,
    });
  });

  it('answers using the real tools, and records each tool call as claude-api', async () => {
    const response = await request(app.getHttpServer())
      .post('/ask')
      .send({ question: 'Can a bloom filter miss an item?' })
      .expect(200);
    const answer = AskResponseSchema.parse(response.body);

    expect(answer).toMatchObject({
      toolCalls: 1,
      stopReason: 'end_turn',
      usage: { inputTokens: 400, outputTokens: 100 },
    });
    expect(answer.answer).toContain('Concepts > Bloom Filter');
    expect(anthropic.calls[0]).toMatchObject({
      messages: [{ role: 'user', content: 'Can a bloom filter miss an item?' }],
    });

    const rows = await app
      .get(DatabaseService)
      .db.execute<{ session_id: string; source: string; client: string; tool: string }>(
        sql`select session_id, source, client, tool from agent_events`,
      );
    expect(rows.rows).toEqual([
      {
        session_id: answer.sessionId,
        source: 'claude-api',
        client: 'preppilot-web',
        tool: 'search_notes',
      },
    ]);
  });

  it('rejects an empty question', async () => {
    await request(app.getHttpServer()).post('/ask').send({ question: '' }).expect(400);
  });
});

describe('Ask without an API key (e2e)', () => {
  const fixture = new GitFixture();
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await startApp(fixture, null);
  });

  afterAll(async () => {
    await app.close();
    fixture.cleanup();
  });

  it('explains that Claude Code / Desktop should be used instead', async () => {
    const status = await request(app.getHttpServer()).get('/ask/status').expect(200);
    const parsed = AskStatusSchema.parse(status.body);
    expect(parsed.available).toBe(false);
    expect(parsed.reason).toContain('Claude Code');

    const answer = await request(app.getHttpServer())
      .post('/ask')
      .send({ question: 'anything' })
      .expect(503);
    expect((answer.body as { message: string }).message).toContain('ANTHROPIC_API_KEY');
  });
});
