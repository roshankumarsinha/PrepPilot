/**
 * How interview scores (0-10) are shown: one colour scale used by the score badges, the
 * heatmap and the weakest-topics lists, so "red" always means the same thing.
 *
 *   0-4  weak   (red)     the topic comes back tomorrow
 *   5-6  okay   (amber)
 *   7-10 strong (green)
 */

/** The three score bands. */
export type ScoreTone = 'weak' | 'okay' | 'strong';

/** Which band a score (or an average) is in. Example: 6.5 -> "okay", 7 -> "strong". */
export function scoreTone(score: number): ScoreTone {
  if (score < 5) return 'weak';
  if (score < 7) return 'okay';
  return 'strong';
}

/** Tailwind classes for a badge or a heatmap cell in each band. */
export const TONE_CLASSES: Record<ScoreTone, string> = {
  weak: 'bg-red-500/15 text-red-700 dark:text-red-300',
  okay: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  strong: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
};

/** Solid colours for the small legend squares (the tints above are too faint at that size). */
export const TONE_SWATCHES: Record<ScoreTone, string> = {
  weak: 'bg-red-500',
  okay: 'bg-amber-500',
  strong: 'bg-emerald-500',
};

/** 6 -> "6/10", 6.25 -> "6.3/10". */
export function formatScore(score: number): string {
  return `${Number.isInteger(score) ? String(score) : score.toFixed(1)}/10`;
}
