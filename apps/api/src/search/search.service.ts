/**
 * SEARCH: finds the chunks that best answer a question.
 *
 * Steps for one search:
 *   1. vector search (meaning): embed the question, find the 50 closest chunks
 *   2. keyword search (words):  find the 50 best chunks containing the words
 *   3. merge both lists with Reciprocal Rank Fusion (rrf.ts)
 *   4. tidy the list: the C++ and JS versions of one problem become ONE result ("also in
 *      JavaScript"), and identical text in two places is shown once
 *   5. add what the page needs: GitHub link to the exact lines, snippet, video title
 *
 * Example: "how does a bloom filter avoid false negatives"
 *   vector finds "Bloom Filter > Key Properties" (meaning), keyword finds it too (words)
 *   -> it is first, matchedBy: ['vector', 'keyword']
 *
 * mode = 'vector' or 'keyword' runs only one of the two searches (to compare them).
 */
import { Inject, Injectable } from '@nestjs/common';
import type { SearchQuery, SearchResponse, SearchResult } from '@preppilot/shared';
import { EMBEDDING_PROVIDER, type EmbeddingProvider } from '../embeddings/embedding.provider';
import { githubLineUrl } from './github-link';
import { reciprocalRankFusion } from './rrf';
import { SearchRepository, type ChunkDetails, type SearchFilters } from './search.repository';

/** How many results each search contributes before merging. */
const CANDIDATES_PER_SEARCH = 50;

/** Thrown when vector search is needed but the embedding model cannot be reached. */
export class EmbeddingUnavailableError extends Error {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'EmbeddingUnavailableError';
}

/** Answers a search query (see the header for the steps). */
@Injectable()
export class SearchService {
  constructor(
    @Inject(EMBEDDING_PROVIDER) private readonly embedder: EmbeddingProvider,
    private readonly repository: SearchRepository,
  ) {}

  /** Runs one search from question to final, tidied result list. */
  async search(query: SearchQuery): Promise<SearchResponse> {
    const startedAt = Date.now();
    const filters: SearchFilters = {
      repos: query.repos,
      kind: query.kind,
      pathPrefix: query.pathPrefix,
    };

    // Both searches run at the same time. allVector: [{ id, similarity }] best first;
    // keyword: chunk ids best first. A mode that skips a search gets an empty list.
    const [allVector, keyword] = await Promise.all([
      query.mode === 'keyword' ? [] : this.vectorMatches(query.q, filters),
      query.mode === 'vector'
        ? []
        : this.repository.keywordMatches(query.q, filters, CANDIDATES_PER_SEARCH),
    ]);
    // Hybrid drops vector matches too weak to mean anything: RRF would otherwise rank the best
    // of them as high as the best exact-word match. Measured with nomic-embed-text:
    //   real questions (event loop, bloom filter, RAG...)  best match 0.71 - 0.84
    //   "quokka" (a word with no meaning to match)         every chunk 0.52 - 0.54
    // Without the cut, "quokka" ranked a random video above the one note containing the word.
    // Vector mode keeps every match, so the two modes can still be compared.
    const vector =
      query.mode === 'hybrid'
        ? allVector.filter((m) => m.similarity >= this.embedder.minUsefulSimilarity)
        : allVector;
    // One merged list, best first: [{ id, score, sources: ['vector', 'keyword'] }, ...]
    const fused = reciprocalRankFusion<'vector' | 'keyword'>([
      { source: 'vector', ids: vector.map((m) => m.id) },
      { source: 'keyword', ids: keyword },
    ]);
    // chunk id -> cosine similarity, shown on each result as "79%".
    const similarity = new Map(vector.map((m) => [m.id, m.similarity]));
    // chunk id -> everything needed to display it (repo, path, lines, snippet...).
    const details = await this.repository.details(
      fused.map((f) => f.id),
      query.q,
    );

    // The final list (at most query.limit results).
    const results: SearchResult[] = [];
    // group key -> the result already shown for that group, and the files it covers, so a
    // later C++/JS twin is added to "also in" instead of becoming a second result.
    const byGroup = new Map<string, { result: SearchResult; places: Set<string> }>();
    for (const { id, score, sources } of fused) {
      const chunk = details.get(id);
      if (!chunk) continue;
      const group = byGroup.get(groupKey(chunk));
      if (group) {
        // Another piece of the same file is not "also in"; another file (the JS twin) is.
        const place = placeOf(chunk);
        if (!group.places.has(place)) {
          group.places.add(place);
          group.result.alsoIn.push({ label: alsoInLabel(chunk), url: sourceUrl(chunk) });
        }
        continue;
      }
      if (results.length >= query.limit) continue; // keep scanning only to collect twins
      const result = toResult(chunk, score, sources, similarity.get(id) ?? null);
      results.push(result);
      byGroup.set(groupKey(chunk), { result, places: new Set([placeOf(chunk)]) });
    }

    return { query: query.q, mode: query.mode, tookMs: Date.now() - startedAt, results };
  }

  /** Embeds the question and finds the closest chunks; explains clearly if Ollama is down. */
  private async vectorMatches(question: string, filters: SearchFilters) {
    let embedding: number[];
    try {
      embedding = await this.embedder.embedQuery(question);
    } catch (error) {
      throw new EmbeddingUnavailableError(
        `Vector search needs Ollama (${(error as Error).message}). Keyword mode still works.`,
      );
    }
    return this.repository.vectorMatches(embedding, filters, CANDIDATES_PER_SEARCH);
  }
}

/** The file (or video) a chunk comes from. */
function placeOf(chunk: ChunkDetails): string {
  return chunk.videoUrl ?? `${chunk.repo ?? ''}/${chunk.path}`;
}

/** C++/JS twins share a problem key; otherwise identical text counts as the same result. */
function groupKey(chunk: ChunkDetails): string {
  return chunk.problemKey && chunk.repoId !== null
    ? `problem:${String(chunk.repoId)}:${chunk.problemKey}`
    : `text:${chunk.contentHash}`;
}

/** Builds the result object the API returns for one chunk. */
function toResult(
  chunk: ChunkDetails,
  score: number,
  sources: ('vector' | 'keyword')[],
  similarity: number | null,
): SearchResult {
  return {
    chunkId: chunk.id,
    headingPath: chunk.headingPath,
    source:
      chunk.videoUrl !== null
        ? {
            type: 'video',
            url: chunk.videoUrl,
            title: chunk.videoTitle,
            channel: chunk.videoChannel,
          }
        : { type: 'note', repo: chunk.repo ?? '', path: chunk.path, url: sourceUrl(chunk) },
    lines: { start: chunk.startLine, end: chunk.endLine },
    snippet: chunk.snippet,
    score,
    similarity,
    matchedBy: sources,
    alsoIn: [],
  };
}

/** Where a result links to: the YouTube video, or the exact lines on GitHub (null if the repo isn't on GitHub). */
function sourceUrl(chunk: ChunkDetails): string | null {
  if (chunk.videoUrl !== null) return chunk.videoUrl;
  if (!chunk.repoUrl || !chunk.commit) return null;
  return githubLineUrl({
    repoUrl: chunk.repoUrl,
    commit: chunk.commit,
    path: chunk.path,
    startLine: chunk.startLine,
    endLine: chunk.endLine,
  });
}

/** "Merge 2 BST (JavaScript)" for a code twin, "repo · path" for duplicated text. */
function alsoInLabel(chunk: ChunkDetails): string {
  if (chunk.videoUrl !== null) return chunk.videoTitle ?? chunk.videoUrl;
  if (chunk.problemKey) return chunk.headingPath.at(-1) ?? chunk.path;
  return `${chunk.repo ?? ''} · ${chunk.path}`;
}
