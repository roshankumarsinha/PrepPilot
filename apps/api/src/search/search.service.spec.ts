/** TEST: how SearchService combines the two searches (with the database replaced by a fake). */
import type { SearchQuery } from '@preppilot/shared';
import type { EmbeddingProvider } from '../embeddings/embedding.provider';
import type { ChunkDetails, SearchRepository } from './search.repository';
import { SearchService } from './search.service';

/** A search result chunk with sensible defaults; `extra` overrides fields. */
const chunk = (id: number, extra: Partial<ChunkDetails> = {}): ChunkDetails => ({
  id,
  headingPath: [`Chunk ${String(id)}`],
  contentHash: `hash-${String(id)}`,
  startLine: 1,
  endLine: 2,
  path: `note-${String(id)}.md`,
  problemKey: null,
  repoId: 1,
  repo: 'notes',
  repoUrl: 'https://github.com/me/notes.git',
  commit: 'abc',
  videoUrl: null,
  videoTitle: null,
  videoChannel: null,
  snippet: '',
  ...extra,
});

/** A SearchService whose database returns the given vector matches, keyword matches and chunks. */
function serviceWith(
  vector: { id: number; similarity: number }[],
  keyword: number[],
  chunks: ChunkDetails[],
) {
  const repository = {
    vectorMatches: jest.fn().mockResolvedValue(vector),
    keywordMatches: jest.fn().mockResolvedValue(keyword),
    details: jest.fn().mockResolvedValue(new Map(chunks.map((c) => [c.id, c]))),
  } as unknown as SearchRepository;
  const embedder = {
    embedQuery: jest.fn().mockResolvedValue([0.1]),
    minUsefulSimilarity: 0.6,
  } as unknown as EmbeddingProvider;
  return new SearchService(embedder, repository);
}

/** A "quokka" search in the given mode, with no filters. */
const query = (mode: SearchQuery['mode']): SearchQuery => ({
  q: 'quokka',
  mode,
  kind: 'all',
  repos: [],
  limit: 10,
});

describe('SearchService', () => {
  it('in hybrid mode, ranks an exact-word match above weak vector-only matches', async () => {
    const service = serviceWith([{ id: 1, similarity: 0.54 }], [2], [chunk(1), chunk(2)]);

    const { results } = await service.search(query('hybrid'));

    expect(results.map((r) => r.chunkId)).toEqual([2]);
  });

  it('in vector mode, keeps weak matches so the modes can be compared', async () => {
    const service = serviceWith([{ id: 1, similarity: 0.54 }], [], [chunk(1)]);
    const { results } = await service.search(query('vector'));
    expect(results.map((r) => [r.chunkId, r.similarity])).toEqual([[1, 0.54]]);
  });

  it('groups C++/JS twins and lists each other file once', async () => {
    const cpp = chunk(1, {
      problemKey: 'Graph/7',
      path: 'cpp/7_dijkstra.cpp',
      headingPath: ['Graph', 'Dijkstra (C++)'],
    });
    const cppPart2 = chunk(2, {
      problemKey: 'Graph/7',
      path: 'cpp/7_dijkstra.cpp',
      headingPath: ['Graph', 'Dijkstra (C++)'],
    });
    const js = chunk(3, {
      problemKey: 'Graph/7',
      path: 'js/7_dijkstra.js',
      headingPath: ['Graph', 'Dijkstra (JavaScript)'],
    });
    const service = serviceWith(
      [
        { id: 1, similarity: 0.8 },
        { id: 2, similarity: 0.78 },
        { id: 3, similarity: 0.77 },
      ],
      [],
      [cpp, cppPart2, js],
    );

    const { results } = await service.search(query('hybrid'));

    expect(results).toHaveLength(1);
    expect(results[0]?.alsoIn.map((a) => a.label)).toEqual(['Dijkstra (JavaScript)']);
  });
});
