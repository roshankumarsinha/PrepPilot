/** TEST: rank fusion and GitHub line links. */
import { githubLineUrl } from './github-link';
import { reciprocalRankFusion } from './rrf';

describe('reciprocalRankFusion', () => {
  it('ranks an item found by both searches above items found by one', () => {
    const fused = reciprocalRankFusion([
      { source: 'vector', ids: [1, 2, 3] },
      { source: 'keyword', ids: [3, 4] },
    ]);
    expect(fused.map((f) => f.id)).toEqual([3, 1, 2, 4]);
    expect(fused[0]).toEqual({ id: 3, score: 1 / 63 + 1 / 61, sources: ['vector', 'keyword'] });
  });

  it('keeps the first-seen order for equal scores', () => {
    const fused = reciprocalRankFusion([
      { source: 'vector', ids: [7] },
      { source: 'keyword', ids: [8] },
    ]);
    expect(fused.map((f) => f.id)).toEqual([7, 8]);
  });

  it('returns nothing for empty lists', () => {
    expect(reciprocalRankFusion([{ source: 'vector', ids: [] }])).toEqual([]);
  });
});

describe('githubLineUrl', () => {
  const base = { commit: 'abc123', path: 'README.md', startLine: 18, endLine: 25 };

  it.each([
    'https://github.com/roshan/notes.git',
    'https://github.com/roshan/notes',
    'git@github.com:roshan/notes.git',
  ])('builds a pinned line link from %s', (repoUrl) => {
    expect(githubLineUrl({ ...base, repoUrl })).toBe(
      'https://github.com/roshan/notes/blob/abc123/README.md#L18-L25',
    );
  });

  it('encodes spaces and symbols in the path, and links a single line', () => {
    expect(
      githubLineUrl({
        ...base,
        repoUrl: 'https://github.com/roshan/DSA.git',
        path: 'Databases&Caching/API Caching/README.md',
        endLine: 18,
      }),
    ).toBe(
      'https://github.com/roshan/DSA/blob/abc123/Databases%26Caching/API%20Caching/README.md#L18',
    );
  });

  it('returns null for repos that are not on GitHub', () => {
    expect(githubLineUrl({ ...base, repoUrl: '/tmp/local-repo' })).toBeNull();
  });
});
