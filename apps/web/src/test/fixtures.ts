/** TEST HELPER: ready-made API answers for web tests. */
import type {
  AgentEvent,
  EvalRunDetail,
  EvalRunSummary,
  HealthResponse,
  IndexStats,
  InterviewDetail,
  InterviewSummary,
  ProgressResponse,
  RepoSummary,
  Round,
  SearchResponse,
  SyncRun,
} from '@preppilot/shared';

/** A /health answer with everything up. */
export const healthyResponse: HealthResponse = {
  status: 'ok',
  db: { status: 'up', latencyMs: 3 },
  ollama: { status: 'up', latencyMs: 8 },
  uptimeSeconds: 125,
  timestamp: '2026-11-27T10:00:00.000Z',
};

/** A /health answer with the database down. */
export const degradedResponse: HealthResponse = {
  status: 'degraded',
  db: { status: 'down', latencyMs: 2000, error: 'connect ECONNREFUSED 127.0.0.1:5432' },
  ollama: { status: 'up', latencyMs: 8 },
  uptimeSeconds: 125,
  timestamp: '2026-11-27T10:00:00.000Z',
};

/** A fake fetch Response with a JSON body and the given status. */
export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** A GET /stats answer matching the real index. */
export const stats: IndexStats = {
  repos: 8,
  documents: 367,
  noteChunks: 1933,
  videos: 130,
  lastSyncAt: null,
};

/** A GET /repos answer with two repos. */
export const repos: RepoSummary[] = [
  {
    name: 'Some-Important-Concepts',
    url: 'https://github.com/roshan/Some-Important-Concepts.git',
    branch: 'master',
    description: null,
    topics: [],
    lastIndexedSha: '09e982560653deab',
    lastSyncedAt: null,
    documentCount: 1,
    chunkCount: 29,
  },
  {
    name: 'DSA',
    url: 'https://github.com/roshan/DSA.git',
    branch: 'master',
    description: null,
    topics: [],
    lastIndexedSha: 'ff6ec8b5421fc37c',
    lastSyncedAt: null,
    documentCount: 319,
    chunkCount: 704,
  },
];

/** A GET /sync/runs answer with one run (the Phase 1 "1 chunk embedded" sync). */
export const syncRuns: SyncRun[] = [
  {
    id: 1,
    repo: 'Some-Important-Concepts',
    trigger: 'cli',
    status: 'success',
    fromSha: 'f3d80fb0000000',
    toSha: '09e98250000000',
    filesChanged: 1,
    chunksAdded: 1,
    chunksRemoved: 1,
    chunksEmbedded: 1,
    error: null,
    startedAt: '2026-11-28T10:00:00.000Z',
    finishedAt: '2026-11-28T10:00:02.000Z',
    durationMs: 1847,
  },
];

/** A GET /search answer with a note, a C++/JS twin and a video. */
export const searchResponse: SearchResponse = {
  query: 'bloom filter',
  mode: 'hybrid',
  tookMs: 42,
  results: [
    {
      chunkId: 7,
      headingPath: ['Some Important Concepts', 'Bloom Filter', 'Key Properties'],
      source: {
        type: 'note',
        repo: 'Some-Important-Concepts',
        path: 'README.md',
        url: 'https://github.com/roshan/Some-Important-Concepts/blob/09e9825/README.md#L18-L25',
      },
      lines: { start: 18, end: 25 },
      snippet:
        '- **No false negatives**: if the \u0001bloom\u0002 \u0001filter\u0002 says _not present_',
      score: 0.0328,
      similarity: 0.79,
      matchedBy: ['vector', 'keyword'],
      alsoIn: [],
    },
    {
      chunkId: 9,
      headingPath: ['Binary Search Tree', 'Merge 2 BST (C++)'],
      source: {
        type: 'note',
        repo: 'DSA',
        path: 'General-DSA-Questions/12_merge2BST.cpp',
        url: 'https://example.test/cpp',
      },
      lines: { start: 1, end: 55 },
      snippet: 'Merge two BSTs',
      score: 0.016,
      similarity: 0.6,
      matchedBy: ['vector'],
      alsoIn: [{ label: 'Merge 2 BST (JavaScript)', url: 'https://example.test/js' }],
    },
    {
      chunkId: 11,
      headingPath: ['YouTube · Timer Queue'],
      source: {
        type: 'video',
        url: 'https://www.youtube.com/watch?v=x',
        title: 'Timer Queue',
        channel: 'Codevolution',
      },
      lines: { start: 1, end: 1 },
      snippet: 'YouTube video "Timer Queue" by Codevolution.',
      score: 0.015,
      similarity: null,
      matchedBy: ['keyword'],
      alsoIn: [],
    },
  ],
};

/** A GET /agent-events answer: one Claude Code session with a search and a chunk read. */
export const agentEvents: AgentEvent[] = [
  {
    id: 2,
    sessionId: 'session-1',
    client: 'claude-code',
    source: 'mcp',
    tool: 'get_chunk',
    args: { chunkId: 771 },
    resultSummary: 'Backend System Design > Consistency in System Design (420 chars)',
    status: 'ok',
    error: null,
    latencyMs: 12,
    createdAt: '2026-11-30T10:00:05.000Z',
  },
  {
    id: 1,
    sessionId: 'session-1',
    client: 'claude-code',
    source: 'mcp',
    tool: 'search_notes',
    args: { query: 'consistent hashing' },
    resultSummary: '8 results, top: Backend System Design > Consistency in System Design',
    status: 'ok',
    error: null,
    latencyMs: 92,
    createdAt: '2026-11-30T10:00:00.000Z',
  },
];

/** The rounds from repos.yaml, as GET /interviews/rounds returns them. */
export const rounds: Round[] = [
  {
    name: 'lld',
    label: 'Low-level design',
    sources: [{ repo: 'namaste-frontend-system-design', paths: ['Design Patterns/'] }],
    topics: 9,
  },
  { name: 'dsa', label: 'DSA', sources: [{ repo: 'DSA', paths: [] }], topics: 320 },
];

/** A running LLD interview with one answered question, as the list shows it. */
export const interviewSummary: InterviewSummary = {
  id: 7,
  roundType: 'lld',
  roundLabel: 'Low-level design',
  focus: null,
  status: 'active',
  client: 'claude-code',
  source: 'mcp',
  startedAt: '2026-12-01T10:00:00.000Z',
  endedAt: null,
  questionCount: 2,
  answered: 1,
  avgScore: 4,
};

/**
 * Interview 7 in full: question 1 answered (4/10) and out of date, question 2 asked and waiting
 * for an answer, and the tool calls behind them.
 */
export const interviewDetail: InterviewDetail = {
  ...interviewSummary,
  summary: null,
  questions: [
    {
      id: 31,
      ordinal: 1,
      repo: 'namaste-frontend-system-design',
      topic: 'Design Patterns > Singleton',
      text: 'When would you choose a singleton, and what does it cost you?',
      isStale: true,
      askedAt: '2026-12-01T10:00:20.000Z',
      sources: [
        {
          chunkId: 812,
          headingPath: ['Design Patterns', 'Singleton'],
          repo: 'namaste-frontend-system-design',
          path: 'Design Patterns/Readme.md',
          lines: { start: 40, end: 52 },
          url: 'https://github.com/me/namaste-frontend-system-design/blob/abc/Design%20Patterns/Readme.md#L40-L52',
          stillCurrent: false,
        },
      ],
      attempt: {
        answer: 'When I need one shared instance, like a logger.',
        score: 4,
        feedback: 'Good example. **Missing**: global state makes testing harder.',
        createdAt: '2026-12-01T10:02:00.000Z',
      },
    },
    {
      id: 32,
      ordinal: 2,
      repo: 'namaste-frontend-system-design',
      topic: 'Design Patterns > Observer',
      text: 'How does the observer pattern decouple a subject from its listeners?',
      isStale: false,
      askedAt: '2026-12-01T10:03:00.000Z',
      sources: [
        {
          chunkId: 815,
          headingPath: ['Design Patterns', 'Observer'],
          repo: 'namaste-frontend-system-design',
          path: 'Design Patterns/Readme.md',
          lines: { start: 60, end: 71 },
          url: 'https://github.com/me/namaste-frontend-system-design/blob/abc/Design%20Patterns/Readme.md#L60-L71',
          stillCurrent: true,
        },
      ],
      attempt: null,
    },
  ],
  timeline: [
    {
      id: 40,
      sessionId: 'mcp-1',
      client: 'claude-code',
      source: 'mcp',
      tool: 'start_session',
      args: { roundType: 'lld' },
      resultSummary: 'Interview 7 · Low-level design · 9 topics',
      status: 'ok',
      error: null,
      latencyMs: 15,
      createdAt: '2026-12-01T10:00:01.000Z',
    },
    {
      id: 41,
      sessionId: 'mcp-1',
      client: 'claude-code',
      source: 'mcp',
      tool: 'next_question',
      args: { interviewId: 7 },
      resultSummary: 'Q1: Design Patterns > Singleton (1 note)',
      status: 'ok',
      error: null,
      latencyMs: 22,
      createdAt: '2026-12-01T10:00:10.000Z',
    },
  ],
};

/** GET /progress after a few interviews: two topics, one weak and due, one strong. */
export const progress: ProgressResponse = {
  totals: { interviews: 3, answers: 5, avgScore: 6.2, topicsPracticed: 2, dueNow: 1 },
  topics: [
    {
      repo: 'namaste-frontend-system-design',
      topic: 'Design Patterns > Singleton',
      section: 'Design Patterns',
      attempts: 2,
      avgScore: 4,
      lastScore: 4,
      ease: 2.18,
      intervalDays: 1,
      dueAt: '2026-11-30T10:00:00.000Z',
      lastReviewedAt: '2026-11-29T10:00:00.000Z',
    },
    {
      repo: 'Some-Important-Concepts',
      topic: 'Some Important Concepts > Bloom Filter',
      section: 'Some Important Concepts',
      attempts: 3,
      avgScore: 8,
      lastScore: 9,
      ease: 2.6,
      intervalDays: 6,
      dueAt: '2099-01-01T10:00:00.000Z',
      lastReviewedAt: '2026-11-30T10:00:00.000Z',
    },
  ],
  heatmap: [
    {
      repo: 'Some-Important-Concepts',
      section: 'Some Important Concepts',
      avgScore: 8,
      attempts: 3,
      topics: 1,
    },
    {
      repo: 'namaste-frontend-system-design',
      section: 'Design Patterns',
      avgScore: 4,
      attempts: 2,
      topics: 1,
    },
  ],
  trend: [
    { day: '2026-11-29', avgScore: 5, answers: 2 },
    { day: '2026-11-30', avgScore: 7, answers: 3 },
  ],
};

/** GET /progress before any interview. */
export const emptyProgress: ProgressResponse = {
  totals: { interviews: 0, answers: 0, avgScore: null, topicsPracticed: 0, dueNow: 0 },
  topics: [],
  heatmap: [],
  trend: [],
};

/** A finished eval run: hybrid best, then vector, then keyword (GET /evals/runs). */
export const evalRun: EvalRunSummary = {
  id: 2,
  trigger: 'cli',
  status: 'success',
  modes: ['hybrid', 'vector', 'keyword'],
  caseCount: 2,
  casesHash: 'abc123abc123',
  chunkCount: 2063,
  done: 6,
  total: 6,
  scores: [
    { mode: 'hybrid', hitAt5: 1, mrr: 0.75, hits: 2, cases: 2 },
    { mode: 'vector', hitAt5: 0.5, mrr: 0.5, hits: 1, cases: 2 },
    { mode: 'keyword', hitAt5: 0.5, mrr: 0.3, hits: 1, cases: 2 },
  ],
  error: null,
  startedAt: '2026-12-02T09:00:00.000Z',
  finishedAt: '2026-12-02T09:00:05.000Z',
  durationMs: 5000,
};

/** An older run that asked different questions (another fingerprint). */
export const olderEvalRun: EvalRunSummary = {
  ...evalRun,
  id: 1,
  casesHash: 'def456def456',
  scores: [
    { mode: 'hybrid', hitAt5: 0.5, mrr: 0.5, hits: 1, cases: 2 },
    { mode: 'vector', hitAt5: 0.5, mrr: 0.25, hits: 1, cases: 2 },
    { mode: 'keyword', hitAt5: 0, mrr: 0, hits: 0, cases: 2 },
  ],
  startedAt: '2026-12-01T09:00:00.000Z',
};

/** Run 2 with its two questions (GET /evals/runs/2). */
export const evalRunDetail: EvalRunDetail = {
  ...evalRun,
  results: [
    {
      caseId: 'bloom',
      question: 'Can a bloom filter say an item is missing when it was added?',
      mode: 'hybrid',
      rank: 1,
      expected: [
        {
          repo: 'Some-Important-Concepts',
          path: 'README.md',
          section: 'Key Properties',
          text: null,
        },
      ],
      results: [
        {
          rank: 1,
          chunkId: 11,
          label: 'Some-Important-Concepts · README.md',
          headingPath: ['Some Important Concepts', 'Bloom Filter', 'Key Properties'],
          url: 'https://github.com/me/Some-Important-Concepts/blob/abc/README.md#L18-L25',
          relevant: true,
        },
      ],
    },
    {
      caseId: 'bloom',
      question: 'Can a bloom filter say an item is missing when it was added?',
      mode: 'vector',
      rank: 7,
      expected: [
        {
          repo: 'Some-Important-Concepts',
          path: 'README.md',
          section: 'Key Properties',
          text: null,
        },
      ],
      results: [
        {
          rank: 1,
          chunkId: 12,
          label: 'Some-Important-Concepts · README.md',
          headingPath: ['Some Important Concepts', 'Bloom Filter', 'Example'],
          url: null,
          relevant: false,
        },
      ],
    },
    {
      caseId: 'bloom',
      question: 'Can a bloom filter say an item is missing when it was added?',
      mode: 'keyword',
      rank: null,
      expected: [
        {
          repo: 'Some-Important-Concepts',
          path: 'README.md',
          section: 'Key Properties',
          text: null,
        },
      ],
      results: [],
    },
  ],
};
