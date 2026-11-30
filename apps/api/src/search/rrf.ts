/**
 * Reciprocal Rank Fusion (RRF): merges several ranked lists into one.
 *
 * Why: vector search and keyword search score results on completely different scales
 * (cosine similarity vs text rank), so their scores cannot be added. RRF only uses the
 * POSITION in each list: score = sum of 1 / (k + rank). Being near the top of either list
 * is good; being near the top of both is best.
 *
 * Example with k = 60:
 *   vector:  [A, B, C]      keyword: [C, D]
 *   A = 1/61 = 0.0164      C = 1/63 + 1/61 = 0.0323  <- in both lists, wins
 *   result:  C, A, D (1/62), B (1/62)  (ties keep the order they first appeared in)
 */

/** The usual constant from the original RRF paper; it dampens the gap between rank 1 and 2. */
export const RRF_K = 60;

/** One merged result: its id, fused score, and which lists contained it. */
export interface Fused<Source extends string> {
  id: number;
  score: number;
  /** Which lists contained this id, e.g. ['vector', 'keyword']. */
  sources: Source[];
}

/** Merges ranked lists of ids into one list, best first (see the header for the formula). */
export function reciprocalRankFusion<Source extends string>(
  lists: { source: Source; ids: number[] }[],
  k = RRF_K,
): Fused<Source>[] {
  const fused = new Map<number, Fused<Source>>();
  for (const { source, ids } of lists) {
    ids.forEach((id, index) => {
      const entry = fused.get(id) ?? { id, score: 0, sources: [] };
      entry.score += 1 / (k + index + 1);
      entry.sources.push(source);
      fused.set(id, entry);
    });
  }
  // Array.prototype.sort is stable, so equal scores keep their first-seen order.
  return [...fused.values()].sort((a, b) => b.score - a.score);
}
