/**
 * Helpers for the Evals page: names and colours of the search modes, the winning mode, the
 * one-sentence result, and the chart data. Pure functions, so they are easy to test.
 *
 * Example: headline([{ mode: "hybrid", hitAt5: 0.969 }, { mode: "vector", hitAt5: 0.906 }, ...])
 *   -> "Hybrid search finds the right note in the top 5 for 96.9% of questions:
 *       +6.3 points over vector-only, +15.6 over keyword-only."
 */
import type { EvalModeScore, EvalRunSummary, SearchMode } from '@preppilot/shared';

/** How each search mode is named on the page. */
export const MODE_LABELS: Record<SearchMode, string> = {
  hybrid: 'Hybrid',
  vector: 'Vector-only',
  keyword: 'Keyword-only',
};

/** One colour per mode for the chart; mid-tones that read on light and dark backgrounds. */
export const MODE_COLORS: Record<SearchMode, string> = {
  hybrid: '#2563eb',
  vector: '#9333ea',
  keyword: '#d97706',
};

/** A ratio as a percentage with one decimal: 0.9688 -> "96.9%". */
export function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

/** The best mode of a run: highest hit@5, then highest MRR. Null for an empty list. */
export function bestMode(scores: EvalModeScore[]): EvalModeScore | null {
  return [...scores].sort((a, b) => b.hitAt5 - a.hitAt5 || b.mrr - a.mrr).at(0) ?? null;
}

/** The run's result in one sentence: the best mode and its lead over each other mode. */
export function headline(scores: EvalModeScore[]): string | null {
  const best = bestMode(scores);
  if (!best) return null;
  const lead = scores
    .filter((s) => s.mode !== best.mode)
    .map((s) => {
      const points = (best.hitAt5 - s.hitAt5) * 100;
      return `${points >= 0 ? '+' : ''}${points.toFixed(1)} points over ${MODE_LABELS[s.mode].toLowerCase()}`;
    });
  const sentence = `${MODE_LABELS[best.mode]} search finds the right note in the top 5 for ${formatPercent(best.hitAt5)} of questions`;
  return lead.length > 0 ? `${sentence}: ${lead.join(', ')}.` : `${sentence}.`;
}

/** How a question's rank looks: found in the top 5, found lower down, or not found. */
export type RankTone = 'hit' | 'low' | 'miss';

/** Rank 1-5 -> hit, 6-10 -> low, not found -> miss. */
export function rankTone(rank: number | null): RankTone {
  if (rank === null) return 'miss';
  return rank <= 5 ? 'hit' : 'low';
}

/** One point of the chart: a finished run and the hit@5 (in %) of each mode it compared. */
export type TrendPoint = { run: string; startedAt: string } & Partial<Record<SearchMode, number>>;

/** Finished runs, oldest first, as chart points: { run: "#3", hybrid: 96.9, vector: 90.6 }. */
export function trendData(runs: EvalRunSummary[]): TrendPoint[] {
  return runs
    .filter((run) => run.status === 'success')
    .sort((a, b) => a.id - b.id)
    .map((run) => {
      const point: TrendPoint = { run: `#${String(run.id)}`, startedAt: run.startedAt };
      for (const score of run.scores) point[score.mode] = Math.round(score.hitAt5 * 1000) / 10;
      return point;
    });
}

/**
 * Whether a run asked different questions from the run before it (newest-first list), so the
 * page can warn that their numbers are not directly comparable.
 */
export function questionsChanged(runs: EvalRunSummary[], index: number): boolean {
  const run = runs[index];
  const previous = runs[index + 1];
  return run !== undefined && previous !== undefined && run.casesHash !== previous.casesHash;
}
