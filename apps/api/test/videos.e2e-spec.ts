/**
 * END-TO-END TEST of Phase 1b (YouTube videos) with a real database and a real git repo.
 * YouTube itself is replaced by a fake, so no real request is made.
 *
 * The story: sync a note with three video links -> look them up -> nothing to do on the
 * second run -> the dead one is reported with its note -> a link removed from the note
 * disappears with its chunk.
 */
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { VideoSummarySchema } from '@preppilot/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ENV } from '../src/config/config.module';
import { loadEnv } from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { EMBEDDING_PROVIDER } from '../src/embeddings/embedding.provider';
import { SyncLock } from '../src/sync/sync-lock';
import { SyncService } from '../src/sync/sync.service';
import { VideosService } from '../src/videos/videos.service';
import { HTTP_FETCH, type HttpFetch } from '../src/videos/youtube.client';
import { FakeEmbeddingProvider } from './fakes';
import { GitFixture } from './git-fixture';

/** The test notes repo's name. */
const REPO = 'video-notes';
/** A video whose title the fake YouTube knows. */
const TIMER = 'https://www.youtube.com/watch?v=timer';
/** A second video the fake YouTube knows. */
const CHECK = 'https://www.youtube.com/watch?v=check';
/** A video the fake YouTube answers 404 for, like a deleted video. */
const DELETED = 'https://www.youtube.com/watch?v=deleted';
/** A link that is not a video, so it must be ignored. */
const ARTICLE = 'https://web.dev/learn/accessibility';

/** The oEmbed URL the client asks for to get a video's title. */
const oembed = (url: string) =>
  `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`;
/** The titles the fake YouTube knows. */
const titles: Record<string, string> = { [TIMER]: 'Timer Queue', [CHECK]: 'Check Queue' };
/** Every URL the fake YouTube was asked for, so tests can check nothing is fetched twice. */
const requested: string[] = [];
/** A fake YouTube: known videos get their title, everything else gets 404. */
const fakeYouTube: HttpFetch = (input) => {
  const url = String(input instanceof Request ? input.url : input);
  requested.push(url);
  const video = Object.keys(titles).find((v) => oembed(v) === url);
  const body = video ? JSON.stringify({ title: titles[video], author_name: 'Codevolution' }) : '';
  return Promise.resolve(new Response(body, { status: video ? 200 : 404 }));
};

// The bold around the first link checks the parser fix: "**url**" must not keep the "**".
const note = (videos: string[]) =>
  `# Event Loop\n\n**▶ ${videos[0] ?? ''}**\n\n${videos
    .slice(1)
    .map((v) => `- [Video](${v})`)
    .join('\n')}\n\n[Docs](${ARTICLE})\n`;

describe('YouTube videos (e2e)', () => {
  const fixture = new GitFixture();
  let app: INestApplication<App>;
  let videos: VideosService;
  let database: DatabaseService;

  const videoChunks = async () => {
    const result = await database.db.execute<{ heading: string }>(sql`
      select array_to_string(c.heading_path, ' > ') as heading from chunks c
      join documents d on d.id = c.document_id where d.video_id is not null order by heading`);
    return result.rows.map((r) => r.heading);
  };
  const syncNotes = () => app.get(SyncService).runNow({ trigger: 'cli', repo: REPO });

  beforeAll(async () => {
    fixture.write('README.md', note([TIMER, CHECK, DELETED])).commit('notes with videos');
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
      .overrideProvider(HTTP_FETCH)
      .useValue(fakeYouTube)
      .compile();
    app = moduleRef.createNestApplication();
    app.useLogger(process.env.E2E_LOGS ? ['error', 'warn', 'log'] : false);
    await app.init();

    videos = app.get(VideosService);
    database = app.get(DatabaseService);
    await database.db.execute(sql`truncate table repos, videos restart identity cascade`);
    await syncNotes();
  });

  afterAll(async () => {
    await app.close();
    fixture.cleanup();
  });

  it('looks up every YouTube link in the notes, and only those', async () => {
    const summary = await videos.fetchNow();

    expect(summary).toMatchObject({
      checked: 3,
      results: { fetched: 2, gone: 1 },
      chunksEmbedded: 2,
    });
    expect(requested.every((url) => url.startsWith('https://www.youtube.com/oembed'))).toBe(true);
  });

  it('stores each found video as one searchable chunk', async () => {
    expect(await videoChunks()).toEqual(['YouTube · Check Queue', 'YouTube · Timer Queue']);
  });

  it('does nothing on the second run', async () => {
    const before = requested.length;
    expect((await videos.fetchNow()).checked).toBe(0);
    expect(requested.length).toBe(before);
  });

  it('reports dead videos with the note that links them', async () => {
    const response = await request(app.getHttpServer()).get('/videos?status=gone').expect(200);
    expect(VideoSummarySchema.array().parse(response.body)).toEqual([
      expect.objectContaining({
        url: DELETED,
        status: 'gone',
        linkedFrom: [{ repo: REPO, path: 'README.md' }],
      }),
    ]);
  });

  it('forgets a video, and its chunk, once no note links it', async () => {
    fixture.write('README.md', note([TIMER, DELETED])).commit('remove the check queue video');
    await syncNotes();
    await videos.fetchNow();

    expect(await videoChunks()).toEqual(['YouTube · Timer Queue']);
  });

  it('answers 409 while a sync holds the lock', async () => {
    const held = await app.get(SyncLock).tryAcquire();
    try {
      await request(app.getHttpServer()).post('/videos/fetch').expect(409);
    } finally {
      await held?.release();
    }
  });
});
