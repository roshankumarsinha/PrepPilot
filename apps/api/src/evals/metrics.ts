/**
 * The two retrieval metrics, as pure functions.
 *
 *   hit@5   did a correct result appear in the top 5? Averaged over questions -> 0..1
 *   MRR@10  1 / rank of the first correct result (1 for rank 1, 0.5 for rank 2, ...), 0 when
 *           none is in the top 10. Averaged over questions -> 0..1
 *
 * Example: ranks [1, 3, null, 6] (null = not found)
 *   hit@5  = 2 / 4 = 0.5          (ranks 1 and 3)
 *   MRR@10 = (1 + 1/3 + 0 + 1/6) / 4 = 0.375
 */
import type { EvalModeScore, SearchMode } from '@preppilot/shared';

/** A correct result in the top HIT_AT results counts as a hit. */
export const HIT_AT = 5;
/** Results looked at per question; also the cut-off for MRR. */
export const MRR_AT = 10;

/** 1-based position of the first relevant item within the first MRR_AT, or null if none. */
export function firstRelevantRank(relevant: boolean[]): number | null {
  const index = relevant.slice(0, MRR_AT).indexOf(true);
  return index === -1 ? null : index + 1;
}

/** hit@5 and MRR@10 for one mode, from the rank each question got (null = not found). */
export function scoreMode(mode: SearchMode, ranks: (number | null)[]): EvalModeScore {
  const cases = ranks.length;
  const hits = ranks.filter((rank) => rank !== null && rank <= HIT_AT).length;
  const reciprocal = ranks.reduce<number>(
    (sum, rank) => sum + (rank !== null && rank <= MRR_AT ? 1 / rank : 0),
    0,
  );
  return {
    mode,
    hits,
    cases,
    hitAt5: cases === 0 ? 0 : round(hits / cases),
    mrr: cases === 0 ? 0 : round(reciprocal / cases),
  };
}

/** Rounds to 4 decimals, so stored scores are tidy (0.8710, not 0.8709677419354839). */
function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}
