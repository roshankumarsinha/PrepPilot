/** TEST HELPER: ready-made API answers for web tests. */
import type {
  AgentEvent,
  HealthResponse,
  IndexStats,
  RepoSummary,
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
