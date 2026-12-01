/**
 * END-TO-END TEST of Phase 4: a mock interview run by Claude over MCP, as the web app sees it.
 *
 * A real MCP client (in memory) plays Claude: it starts an LLD round, gets two questions, asks
 * them, records scored answers and ends the interview. The test then checks the live events,
 * the REST endpoints the Interview and Progress pages use, spaced repetition (a due topic comes
 * first), and that editing a note marks the questions built from it as out of date.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult, GetPromptResult } from '@modelcontextprotocol/sdk/types.js';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  InterviewDetailSchema,
  InterviewSummarySchema,
  ProgressResponseSchema,
  RoundSchema,
  type AppEvent,
} from '@preppilot/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types';
import { NoteTools } from '../src/agent-tools/note-tools';
import { ToolCallRecorder } from '../src/agent-tools/tool-call-recorder';
import { AppModule } from '../src/app.module';
import { ENV } from '../src/config/config.module';
import { loadEnv } from '../src/config/env';
import { DatabaseService } from '../src/database/database.service';
import { EMBEDDING_PROVIDER } from '../src/embeddings/embedding.provider';
import { EventStreamService } from '../src/events/event-stream.service';
import { InterviewService } from '../src/interview/interview.service';
import { InterviewTools } from '../src/interview/interview-tools';
import { mockInterviewMcpPrompt } from '../src/interview/mock-interview-prompt';
import { createMcpServer } from '../src/mcp/create-mcp-server';
import { SyncService } from '../src/sync/sync.service';
import { FakeEmbeddingProvider } from './fakes';
import { GitFixture } from './git-fixture';

/** The test notes repo's name. */
const REPO = 'interview-notes';
/** A `## title` section long enough to be its own topic (over 200 characters). */
const section = (title: string, sentence: string) => `## ${title}\n\n${`${sentence} `.repeat(5)}\n`;
/** The LLD note: two topics, Singleton and Observer. `singleton` changes the first one's text. */
const patterns = (
  singleton = 'A singleton class has exactly one instance and a global access point.',
) =>
  `# Patterns\n\n${section('Singleton', singleton)}\n${section('Observer', 'An observer subscribes to a subject and is notified of every change.')}`;
/** A note outside the LLD round's folder; its topic must never be asked in that round. */
const caching = `# Caching\n\n${section('Write Through', 'Write-through caching writes to the cache and the database together.')}`;
/** The rounds section of the test repos.yaml: LLD uses only the lld/ folder. */
const ROUNDS = `rounds:\n  - name: lld\n    label: Low-level design\n    sources:\n      - repo: ${REPO}\n        paths: [lld/]\n`;

/** The text of the first content block of an MCP tool result. */
const text = (result: unknown) => ((result as CallToolResult).content[0] as { text: string }).text;

describe('Mock interview (e2e)', () => {
  const fixture = new GitFixture();
  let app: INestApplication<App>;
  let client: Client;
  /** Every live event announced since the test started. */
  const live: AppEvent[] = [];

  /** Calls one tool as Claude would; fails the test if the tool returns an error. */
  async function call(name: string, args: Record<string, unknown>): Promise<string> {
    const result = await client.callTool({ name, arguments: args });
    if (result.isError) throw new Error(`${name} failed: ${text(result)}`);
    return text(result);
  }

  /** Calls a tool that is expected to fail and returns its error text. */
  async function callFailing(name: string, args: Record<string, unknown>): Promise<string> {
    const result = await client.callTool({ name, arguments: args });
    expect(result.isError).toBe(true);
    return text(result);
  }

  /** GETs an API path and checks the body against `schema`. */
  async function get<T>(path: string, schema: { parse(value: unknown): T }): Promise<T> {
    const response = await request(app.getHttpServer()).get(path).expect(200);
    return schema.parse(response.body);
  }

  /** Waits (up to 1 s) until `count` live events of `type` have arrived. */
  async function waitForEvents(type: AppEvent['type'], count: number): Promise<void> {
    for (let i = 0; i < 50 && live.filter((e) => e.type === type).length < count; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  beforeAll(async () => {
    fixture.write('lld/patterns.md', patterns()).write('notes/caching.md', caching).commit('notes');
    const env = {
      ...loadEnv(),
      REPOS_CONFIG: fixture.writeConfig(REPO, ROUNDS),
      DATA_DIR: fixture.dataDir,
    };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ENV)
      .useValue(env)
      .overrideProvider(EMBEDDING_PROVIDER)
      .useValue(new FakeEmbeddingProvider())
      .compile();
    app = moduleRef.createNestApplication();
    app.useLogger(false);
    await app.init();
    await app
      .get(DatabaseService)
      .db.execute(
        sql`truncate table repos, videos, agent_events, interview_sessions restart identity cascade`,
      );
    await app.get(SyncService).runNow({ trigger: 'cli', repo: REPO });
    app.get(EventStreamService).events.subscribe((e) => live.push(e));

    // The same tools and prompt as mcp.main.ts, connected to a real MCP client in memory.
    const server = createMcpServer(
      [...app.get(NoteTools).all(), ...app.get(InterviewTools).all()],
      app.get(ToolCallRecorder),
      [mockInterviewMcpPrompt(app.get(InterviewService))],
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    client = new Client({ name: 'claude-code', version: 'test' });
    await client.connect(clientSide);
  });

  afterAll(async () => {
    await client.close();
    await app.close();
    fixture.cleanup();
  });

  it('offers the interview tools (marked as writing) and the mock-interview prompt', async () => {
    const { tools } = await client.listTools();
    const writing = tools.filter((t) => t.annotations?.readOnlyHint === false).map((t) => t.name);
    expect(writing).toEqual([
      'start_session',
      'next_question',
      'ask_question',
      'record_answer',
      'end_session',
    ]);

    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => [p.name, p.arguments?.map((a) => a.name)])).toEqual([
      ['mock-interview', ['roundType', 'focus']],
    ]);
    const prompt: GetPromptResult = await client.getPrompt({
      name: 'mock-interview',
      arguments: { roundType: 'lld' },
    });
    const promptText = (prompt.messages[0]?.content as { text: string }).text;
    expect(promptText).toContain('Call start_session with roundType "lld"');
    expect(promptText).toContain('- lld: Low-level design');
  });

  it('lists the rounds with the topics they can ask about', async () => {
    const rounds = await get('/interviews/rounds', RoundSchema.array());
    expect(rounds).toEqual([
      {
        name: 'lld',
        label: 'Low-level design',
        sources: [{ repo: REPO, paths: ['lld/'] }],
        topics: 2,
      },
    ]);
  });

  it('runs a whole interview and shows it on the Interview and Progress pages', async () => {
    const started = await call('start_session', { roundType: 'lld' });
    expect(started).toMatch(/^Interview 1 started: Low-level design\. 2 topics available\./);
    expect(started).toContain('Score each answer from 0 to 10');

    // Question 1: it must come from the lld/ folder, and must be asked before it is answered.
    const first = await call('next_question', { interviewId: 1 });
    const firstTopic = /topic: (.+) \(/.exec(first)?.[1] ?? '';
    expect(['Patterns > Singleton', 'Patterns > Observer']).toContain(firstTopic);
    expect(first).toContain('questionId 1');
    expect(
      await callFailing('record_answer', { questionId: 1, answer: 'a', score: 5, feedback: 'f' }),
    ).toContain('Call ask_question');
    await call('ask_question', {
      questionId: 1,
      question: 'What problem does this pattern solve?',
    });
    expect(
      await call('record_answer', {
        questionId: 1,
        answer: 'Not sure.',
        score: 3,
        feedback: '**Missed** the key idea.',
      }),
    ).toContain('scored 3/10');
    expect(
      await callFailing('record_answer', {
        questionId: 1,
        answer: 'again',
        score: 9,
        feedback: 'f',
      }),
    ).toContain('already answered');

    // Question 2: the other LLD topic. Then nothing is left (the caching note is not in the round).
    const second = await call('next_question', { interviewId: 1 });
    const secondTopic = /topic: (.+) \(/.exec(second)?.[1] ?? '';
    expect(secondTopic).not.toBe(firstTopic);
    await call('ask_question', { questionId: 2, question: 'When would you use it?' });
    await call('record_answer', {
      questionId: 2,
      answer: 'A good answer.',
      score: 9,
      feedback: 'Great.',
    });
    expect(await call('next_question', { interviewId: 1 })).toContain(
      'Every topic in this round has been asked',
    );

    const ended = await call('end_session', { interviewId: 1, summary: 'Solid on one pattern.' });
    expect(ended).toContain('2 questions, 2 answered, average 6/10');
    expect(ended).toContain(`Review soon (scored 5 or less): ${firstTopic}.`);
    expect(await callFailing('next_question', { interviewId: 1 })).toContain('has ended');

    // Every step was announced live, so an open Interview page follows along.
    await waitForEvents('interview.updated', 8);
    expect(live.flatMap((e) => (e.type === 'interview.updated' ? [e.change] : []))).toEqual([
      'started',
      'question',
      'asked',
      'answered',
      'question',
      'asked',
      'answered',
      'ended',
    ]);

    const [summary] = await get('/interviews', InterviewSummarySchema.array());
    expect(summary).toMatchObject({
      id: 1,
      roundType: 'lld',
      status: 'ended',
      client: 'claude-code',
      source: 'mcp',
      questionCount: 2,
      answered: 2,
      avgScore: 6,
    });

    const detail = await get('/interviews/1', InterviewDetailSchema);
    expect(detail.summary).toBe('Solid on one pattern.');
    expect(detail.questions.map((q) => [q.topic, q.text, q.attempt?.score])).toEqual([
      [firstTopic, 'What problem does this pattern solve?', 3],
      [secondTopic, 'When would you use it?', 9],
    ]);
    expect(detail.questions[0]?.sources).toEqual([
      expect.objectContaining({ repo: REPO, path: 'lld/patterns.md', stillCurrent: true }),
    ]);
    // The timeline holds every tool call of the interview, failed ones included.
    expect(detail.timeline.map((e) => e.tool)).toEqual([
      'start_session',
      'next_question',
      'record_answer',
      'ask_question',
      'record_answer',
      'record_answer',
      'next_question',
      'ask_question',
      'record_answer',
      'next_question',
      'end_session',
      'next_question',
    ]);

    const progress = await get('/progress', ProgressResponseSchema);
    expect(progress.totals).toEqual({
      interviews: 1,
      answers: 2,
      avgScore: 6,
      topicsPracticed: 2,
      dueNow: 0,
    });
    // Weakest first; a weak answer comes back tomorrow.
    expect(progress.topics.map((t) => [t.topic, t.lastScore, t.intervalDays])).toEqual([
      [firstTopic, 3, 1],
      [secondTopic, 9, 1],
    ]);
    expect(progress.heatmap).toEqual([
      { repo: REPO, section: 'Patterns', avgScore: 6, attempts: 2, topics: 2 },
    ]);
    expect(progress.trend).toEqual([expect.objectContaining({ avgScore: 6, answers: 2 })]);
  });

  it('asks a topic that is due for review first', async () => {
    const database = app.get(DatabaseService).db;
    await database.execute(
      sql`update topic_stats set due_at = now() - interval '1 day' where topic = 'Patterns > Observer'`,
    );
    await call('start_session', { roundType: 'lld' });
    expect(await call('next_question', { interviewId: 2 })).toContain('topic: Patterns > Observer');
    await call('end_session', { interviewId: 2 });

    // Interview 2 ran on the same connection right after interview 1; neither timeline shows
    // the other's calls.
    const first = await get('/interviews/1', InterviewDetailSchema);
    expect(first.timeline.at(-1)?.tool).toBe('next_question');
    expect(first.timeline).toHaveLength(12);
    const second = await get('/interviews/2', InterviewDetailSchema);
    expect(second.timeline.map((e) => e.tool)).toEqual([
      'start_session',
      'next_question',
      'end_session',
    ]);
  });

  it('marks questions out of date when their note changes, and says so live', async () => {
    fixture
      .write(
        'lld/patterns.md',
        patterns('A singleton is now created lazily on first use, with a lock.'),
      )
      .commit('rewrite singleton');
    await app.get(SyncService).runNow({ trigger: 'cli', repo: REPO });
    await waitForEvents('questions.stale', 1);
    expect(live.find((e) => e.type === 'questions.stale')).toMatchObject({ count: 1 });

    const detail = await get('/interviews/1', InterviewDetailSchema);
    const singleton = detail.questions.find((q) => q.topic === 'Patterns > Singleton');
    const observer = detail.questions.find((q) => q.topic === 'Patterns > Observer');
    expect(singleton).toMatchObject({
      isStale: true,
      sources: [expect.objectContaining({ stillCurrent: false })],
    });
    expect(observer).toMatchObject({ isStale: false });
  });

  it('explains wrong rounds, unmatched focus and unknown interviews', async () => {
    expect(await callFailing('start_session', { roundType: 'hld' })).toBe(
      'There is no round called "hld". Rounds: lld (Low-level design).',
    );
    expect(await callFailing('start_session', { roundType: 'lld', focus: 'kubernetes' })).toContain(
      'No notes in the Low-level design round match "kubernetes"',
    );
    expect(await call('start_session', { roundType: 'LLD', focus: 'observer' })).toContain(
      '(focus: observer). 1 topic available.',
    );
    await request(app.getHttpServer()).get('/interviews/999').expect(404);
  });
});
