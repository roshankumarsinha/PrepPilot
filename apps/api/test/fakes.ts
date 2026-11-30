/**
 * TEST HELPER: a fake embedding model.
 *
 * Why: tests must run anywhere (including GitHub Actions) without Ollama.
 *
 * How: a "bag of words" vector. Each word is hashed to one of the 768 positions, so texts
 * that share words get similar vectors, which is enough to test vector search:
 *   "bloom filter false positives" is closer to a Bloom Filter note than to a graph note.
 * The same text always gets the same vector. Every text it was asked to embed is recorded,
 * so tests can check "exactly 1 chunk was embedded".
 */
import { createHash } from 'node:crypto';
import type { EmbeddingProvider } from '../src/embeddings/embedding.provider';

/** Stands in for Ollama in tests (see the header). */
export class FakeEmbeddingProvider implements EmbeddingProvider {
  /** Model name stored on chunks embedded in tests. */
  readonly model = 'fake-embed';
  /** Same size as the real model, so vectors fit the vector(768) column. */
  readonly dimensions = 768;
  /** Word-overlap vectors have their own similarity scale, so no cut-off is applied. */
  readonly minUsefulSimilarity = 0;
  /** Every text embedded so far, so a test can count them. */
  readonly embedded: string[] = [];

  /** Returns a word-based vector per text and records the texts. */
  embedDocuments(texts: string[]): Promise<number[][]> {
    this.embedded.push(...texts);
    return Promise.resolve(texts.map((text) => this.vector(text)));
  }

  /** Returns the word-based vector of a question. */
  embedQuery(text: string): Promise<number[]> {
    return Promise.resolve(this.vector(text));
  }

  /** Always available. */
  checkAvailability(): Promise<{ available: boolean }> {
    return Promise.resolve({ available: true });
  }

  /** The bag-of-words vector: each word adds 1 at the position its hash picks. */
  private vector(text: string): number[] {
    const vector = new Array<number>(this.dimensions).fill(0);
    vector[0] = 0.01; // never all zeros, so cosine distance is always defined
    for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
      const position = createHash('sha256').update(word).digest().readUInt32BE(0) % this.dimensions;
      vector[position] = (vector[position] ?? 0) + 1;
    }
    return vector;
  }
}
