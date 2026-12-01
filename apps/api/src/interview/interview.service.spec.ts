/** TEST: how a question's source notes are chosen, and how a topic's section is found. */
import type { TopicChunk } from './interview.repository';
import { sectionOf, selectSourceChunks } from './interview.service';

/** A chunk of `chars` characters with id `id`. */
const chunk = (id: number, chars: number): TopicChunk => ({
  id,
  contentHash: `h${String(id)}`,
  content: 'x'.repeat(chars),
  headingPath: ['Doc', 'Topic'],
  path: 'doc.md',
  startLine: 1,
  endLine: 2,
  repoUrl: 'https://github.com/example/notes.git',
  commit: 'abc',
});

describe('selectSourceChunks', () => {
  it('takes the first chunks in reading order, at most four', () => {
    const chunks = [1, 2, 3, 4, 5].map((id) => chunk(id, 100));
    expect(selectSourceChunks(chunks).map((c) => c.id)).toEqual([1, 2, 3, 4]);
  });

  it('stops before the notes get too long, but always keeps the first chunk', () => {
    expect(selectSourceChunks([chunk(1, 4000), chunk(2, 4000)]).map((c) => c.id)).toEqual([1]);
    expect(selectSourceChunks([chunk(1, 9000)]).map((c) => c.id)).toEqual([1]);
    expect(selectSourceChunks([])).toEqual([]);
  });
});

describe('sectionOf', () => {
  it('returns the first part of a topic', () => {
    expect(sectionOf('Design Patterns > Singleton')).toBe('Design Patterns');
    expect(sectionOf('Bloom Filter')).toBe('Bloom Filter');
  });
});
