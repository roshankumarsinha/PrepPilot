/**
 * END-TO-END TEST of Phase 5: retrieval evals, with a real database and git repo (and the
 * bag-of-words fake embedding model).
 *
 * The story: index a few notes -> write an evals.yaml with their questions -> POST /evals/run
 * asks every question with each mode through the real search -> the run, its scores and the
 * per-question results are stored and announced live -> broken answer keys, a second run while
 * one is busy, and unknown run ids are refused clearly.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  EvalRunDetailSchema,
  EvalRunSummarySchema,
  EvalStartedSchema,
  type AppEvent,
  type EvalRunDetail,
} from '@preppilot/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { tryAdvisoryLock } from '../src/common/advisory-lock';
import { ENV } from '../src/config/config.module';
import { loadEnv } from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { evalRuns } from '../src/database/schema';
import { EMBEDDING_PROVIDER } from '../src/embeddings/embedding.provider';
import { EVALS_LOCK_KEY } from '../src/evals/evals.service';
import { EventStreamService } from '../src/events/event-stream.service';
import { SyncService } from '../src/sync/sync.service';
import { FakeEmbeddingProvider } from './fakes';
import { GitFixture } from './git-fixture';

/** The test notes repo's name. */
const REPO = 'eval-notes';
/** Bloom filter text, long enough to be its own chunk (smaller sections are merged). */
const bloomText =
  'A bloom filter is a space efficient probabilistic set. It never gives false negatives, but false positives are possible. '.repeat(
    3,
  );
/** Graph text, long enough to be its own chunk. */
const graphText =
  'A graph has vertices and edges. Breadth first search visits neighbours level by level. '.repeat(
    4,
  );
/** A README with two sections: the two answers the eval looks for. */
const concepts = `# Concepts\n\n## Bloom Filter\n\n${bloomText}\n\n## Graphs\n\n${graphText}\n`;
/** The same solution in two languages; either counts as the answer. */
const twin = (lang: string) =>
  `// Merge two binary search trees into one balanced tree (${lang}).\nfunction mergeTrees() {}\n`;

/** An evals.yaml with three answerable questions. */
const EVALS = `cases:
  - id: bloom
    question: does a bloom filter give false negatives
    expect:
      - { repo: ${REPO}, path: concepts.md, section: Bloom Filter }
  - id: bfs
    question: which search visits neighbours level by level
    expect:
      - { repo: ${REPO}, path: concepts.md, section: graphs }
  - id: merge-trees
    question: merge two binary search trees
    expect:
      - { repo: ${REPO}, path: cpp/12_mergeBST.cpp }
      - { repo: ${REPO}, path: js/12_mergeBST.js }
`;

describe('Retrieval evals (e2e)', () => {
  const fixture = new GitFixture();
  /** Where the test's evals.yaml lives; rewritten by the "broken answer key" test. */
  const evalsPath = join(fixture.root, 'evals.yaml');
  let app: INestApplication<App>;
  let database: DatabaseService;

  /** Starts a run over HTTP and waits until it is no longer running. */
  const runEvals = async (body: object = {}): Promise<EvalRunDetail> => {
    const started = await request(app.getHttpServer()).post('/evals/run').send(body).expect(202);
    const { runId } = EvalStartedSchema.parse(started.body);
    for (let i = 0; i < 100; i++) {
      const response = await request(app.getHttpServer())
        .get(`/evals/runs/${String(runId)}`)
        .expect(200);
      const run = EvalRunDetailSchema.parse(response.body);
      if (run.status !== 'running') return run;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`Eval run ${String(runId)} did not finish`);
  };

  beforeAll(async () => {
    fixture
      .write('concepts.md', concepts)
      .write('cpp/12_mergeBST.cpp', twin('C++'))
      .write('js/12_mergeBST.js', twin('JavaScript'))
      .commit('notes');
    writeFileSync(evalsPath, EVALS);
    const env = {
      ...loadEnv(),
      REPOS_CONFIG: fixture.writeConfig(REPO),
      DATA_DIR: fixture.dataDir,
      EVALS_CONFIG: evalsPath,
    };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ENV)
      .useValue(env)
      .overrideProvider(EMBEDDING_PROVIDER)
      .useValue(new FakeEmbeddingProvider())
      .compile();
    app = moduleRef.createNestApplication();
    app.useLogger(process.env.E2E_LOGS ? ['error', 'warn', 'log'] : false);
    await app.init();
    database = app.get(DatabaseService);
    await database.db.execute(
      sql`truncate table repos, videos, eval_runs restart identity cascade`,
    );
    await app.get(SyncService).runNow({ trigger: 'manual', repo: REPO });
  });

  afterAll(async () => {
    await app.close();
    fixture.cleanup();
  });

  it('asks every question with each mode and stores the scores and results', async () => {
    const received: AppEvent[] = [];
    const subscription = app
      .get(EventStreamService)
      .events.subscribe((event) => received.push(event));
    let run: EvalRunDetail;
    try {
      run = await runEvals();
      // NOTIFY is delivered asynchronously; wait until the last event arrives.
      for (let i = 0; i < 50 && !received.some((e) => e.type === 'evals.finished'); i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    } finally {
      subscription.unsubscribe();
    }

    expect(run.status).toBe('success');
    expect(run).toMatchObject({ trigger: 'manual', caseCount: 3, done: 9, total: 9 });
    expect(run.modes).toEqual(['hybrid', 'vector', 'keyword']);
    // Every question has an obvious answer, so hybrid finds all three in the top 5.
    expect(run.scores.find((s) => s.mode === 'hybrid')).toMatchObject({
      hits: 3,
      cases: 3,
      hitAt5: 1,
    });
    expect(run.results).toHaveLength(9);

    // The bloom question's correct chunk is marked, and its rank is where it appeared.
    const bloom = run.results.find((r) => r.caseId === 'bloom' && r.mode === 'hybrid');
    expect(bloom?.rank).toBe(1);
    expect(bloom?.results[0]).toMatchObject({
      rank: 1,
      label: `${REPO} · concepts.md`,
      headingPath: ['Concepts', 'Bloom Filter'],
      relevant: true,
    });
    // Section names match case-insensitively ("graphs" finds "## Graphs").
    expect(run.results.find((r) => r.caseId === 'bfs' && r.mode === 'hybrid')?.rank).toBe(1);
    // Either language of a C++/JS twin counts as the answer.
    expect(run.results.find((r) => r.caseId === 'merge-trees' && r.mode === 'keyword')?.rank).toBe(
      1,
    );

    const types = received.map((e) => e.type);
    expect(types.filter((t) => t === 'evals.progress')).toHaveLength(9);
    expect(types.at(-1)).toBe('evals.finished');
  });

  it('lists runs newest first and compares only the modes asked for', async () => {
    const run = await runEvals({ modes: ['keyword'] });
    expect(run.modes).toEqual(['keyword']);
    expect(run.scores.map((s) => s.mode)).toEqual(['keyword']);

    const response = await request(app.getHttpServer()).get('/evals/runs?limit=2').expect(200);
    const runs = EvalRunSummarySchema.array().parse(response.body);
    expect(runs.map((r) => r.id)).toEqual([run.id, run.id - 1]);
  });

  it('refuses an answer key that points at a missing section, listing every broken case', async () => {
    writeFileSync(
      evalsPath,
      EVALS.replace('section: Bloom Filter', 'section: Cuckoo Filter').replace(
        'path: concepts.md, section: graphs',
        'path: gone.md',
      ),
    );
    try {
      const before = await database.db.select().from(evalRuns);
      const response = await request(app.getHttpServer()).post('/evals/run').expect(400);
      const message = (response.body as { message: string }).message;
      expect(message).toContain(`bloom: ${REPO}/concepts.md › Cuckoo Filter`);
      expect(message).toContain(`bfs: ${REPO}/gone.md`);
      // Nothing was stored for the refused run.
      expect(await database.db.select().from(evalRuns)).toHaveLength(before.length);
    } finally {
      writeFileSync(evalsPath, EVALS);
    }
  });

  it('refuses a second run while one is in progress (409)', async () => {
    const held = await tryAdvisoryLock(database.pool, EVALS_LOCK_KEY);
    try {
      const response = await request(app.getHttpServer()).post('/evals/run').expect(409);
      expect((response.body as { message: string }).message).toBe(
        'An eval run is already in progress',
      );
    } finally {
      await held?.release();
    }
  });

  it('marks a run left "running" by a stopped process as failed on the next run', async () => {
    const [stuck] = await database.db
      .insert(evalRuns)
      .values({ trigger: 'cli', modes: ['hybrid'], caseCount: 3, casesHash: 'x', chunkCount: 1 })
      .returning();
    await runEvals({ modes: ['keyword'] });

    const response = await request(app.getHttpServer())
      .get(`/evals/runs/${String(stuck?.id)}`)
      .expect(200);
    expect(EvalRunDetailSchema.parse(response.body)).toMatchObject({
      status: 'failed',
      error: 'Interrupted: the process running it stopped.',
    });
  });

  it('rejects unknown modes (400) and unknown runs (404)', async () => {
    await request(app.getHttpServer())
      .post('/evals/run')
      .send({ modes: ['fuzzy'] })
      .expect(400);
    await request(app.getHttpServer()).get('/evals/runs/9999').expect(404);
  });
});
