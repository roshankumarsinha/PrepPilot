/**
 * END-TO-END TEST of Phase 2: search and live events, with a real database and git repo
 * (and the bag-of-words fake embedding model).
 *
 * The story: index a few notes -> hybrid, keyword and vector search find the right chunk,
 * with a pinned line link -> C++/JS twins show as one result -> filters work -> the events of
 * a sync arrive in order -> after editing a note and syncing, the new text is found
 * (the Phase 2 "Done when", automated).
 */
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SearchResponseSchema, type AppEvent, type SearchResponse } from '@preppilot/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ENV } from '../src/config/config.module';
import { loadEnv } from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { EMBEDDING_PROVIDER } from '../src/embeddings/embedding.provider';
import { EventStreamService } from '../src/events/event-stream.service';
import { SyncService } from '../src/sync/sync.service';
import { FakeEmbeddingProvider } from './fakes';
import { GitFixture } from './git-fixture';

/** The test notes repo's name. */
const REPO = 'search-notes';
// Each section is over 300 characters, so it stays its own chunk (smaller ones are merged).
const bloomText =
  'A bloom filter is a space efficient probabilistic set. It never gives false negatives, but false positives are possible. '.repeat(
    3,
  );
/** Text for the Graphs section, long enough to be its own chunk. */
const graphText =
  'A graph has vertices and edges. Breadth first search visits neighbours level by level. '.repeat(
    4,
  );
/** A README with a Bloom Filter and a Graphs section. */
const bloom = `# Concepts\n\n## Bloom Filter\n\n${bloomText}\n\n## Graphs\n\n${graphText}\n`;
/** A short note about React hooks, for the path filter tests. */
const hooks = `# Hooks\n\nuseCallback memoizes a function between renders so children do not re-render.\n`;
/** The same solution in two languages, for the C++/JS twin grouping test. */
const twin = (lang: string) =>
  `// Merge two binary search trees into one balanced tree (${lang}).\nfunction mergeTrees() {}\n`;

describe('Search and live events (e2e)', () => {
  const fixture = new GitFixture();
  let app: INestApplication<App>;

  const search = async (query: string): Promise<SearchResponse> => {
    const response = await request(app.getHttpServer()).get(`/search?${query}`).expect(200);
    return SearchResponseSchema.parse(response.body);
  };
  const syncNotes = () => app.get(SyncService).runNow({ trigger: 'manual', repo: REPO });

  beforeAll(async () => {
    fixture
      .write('concepts.md', bloom)
      .write('react/hooks.md', hooks)
      .write('cpp/12_mergeBST.cpp', twin('C++'))
      .write('js/12_mergeBST.js', twin('JavaScript'))
      .commit('notes');
    const env = {
      ...loadEnv(),
      REPOS_CONFIG: fixture.writeConfig(REPO),
      DATA_DIR: fixture.dataDir,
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
    await app
      .get(DatabaseService)
      .db.execute(sql`truncate table repos, videos restart identity cascade`);
    await syncNotes();
  });

  afterAll(async () => {
    await app.close();
    fixture.cleanup();
  });

  it('finds a chunk by meaning and words, with a link to its exact lines', async () => {
    const { results } = await search('q=does a bloom filter give false negatives');
    const [top] = results;

    expect(top?.headingPath).toEqual(['Concepts', 'Bloom Filter']);
    expect(top?.matchedBy).toEqual(['vector', 'keyword']);
    expect(top?.lines).toEqual({ start: 3, end: 6 });
    expect(top?.snippet).toContain('\u0001bloom\u0002');
    // The fixture is a local folder, not GitHub, so there is no web link.
    expect(top?.source).toEqual({ type: 'note', repo: REPO, path: 'concepts.md', url: null });
  });

  it('runs only keyword search in keyword mode', async () => {
    const { results } = await search('q=useCallback&mode=keyword');
    expect(results.map((r) => r.headingPath.at(-1))).toEqual(['Hooks']);
    expect(results[0]?.similarity).toBeNull();
  });

  it('runs only vector search in vector mode', async () => {
    const { results } = await search('q=breadth first search graph&mode=vector&limit=1');
    expect(results[0]?.headingPath.at(-1)).toBe('Graphs');
    expect(results[0]?.matchedBy).toEqual(['vector']);
  });

  it('shows the C++ and JavaScript versions of a problem as one result', async () => {
    const { results } = await search('q=merge two binary search trees&kind=notes');
    const merge = results.filter((r) => r.headingPath.at(-1)?.startsWith('Merge BST'));
    expect(merge).toHaveLength(1);
    expect(merge[0]?.alsoIn).toHaveLength(1);
  });

  it('filters by path prefix and by repo', async () => {
    const { results } = await search('q=function&pathPrefix=react/');
    expect(
      results.every((r) => r.source.type === 'note' && r.source.path.startsWith('react/')),
    ).toBe(true);
    expect((await search('q=bloom&repo=some-other-repo')).results).toEqual([]);
  });

  it('rejects an empty question', async () => {
    await request(app.getHttpServer()).get('/search?q=').expect(400);
  });

  it('streams the events of a sync in order', async () => {
    const received: AppEvent[] = [];
    const subscription = app
      .get(EventStreamService)
      .events.subscribe((event) => received.push(event));
    try {
      await syncNotes();
      // NOTIFY is delivered asynchronously; wait until the last event arrives.
      for (let i = 0; i < 50 && !received.some((e) => e.type === 'sync.finished'); i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    } finally {
      subscription.unsubscribe();
    }
    expect(received.map((e) => e.type)).toEqual([
      'sync.started',
      'sync.repo.started',
      'sync.repo.progress',
      'sync.repo.finished',
      'sync.finished',
    ]);
  });

  it('finds newly pushed text right after a sync (Phase 2 "Done when")', async () => {
    expect((await search('q=zanzibar&mode=keyword')).results).toEqual([]);

    fixture.write('concepts.md', `${bloom}\nLike ripples spreading around Zanzibar.\n`);
    fixture.commit('add a sentence');
    await syncNotes();

    const { results } = await search('q=zanzibar');
    expect(results[0]?.headingPath).toEqual(['Concepts', 'Graphs']);
  });

  it('serves the dashboard numbers', async () => {
    const response = await request(app.getHttpServer()).get('/stats').expect(200);
    expect(response.body).toMatchObject({ repos: 1, documents: 4, videos: 0 });
  });
});
