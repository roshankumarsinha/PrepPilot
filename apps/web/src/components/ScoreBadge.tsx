/** A score like "7/10", coloured by how good it is (see lib/score.ts). */
import { cn } from '@/lib/utils';
import { formatScore, scoreTone, TONE_CLASSES } from '../lib/score';

/** A small rounded score label; `label` overrides the text (the colour still follows `score`). */
export function ScoreBadge({ score, label }: { score: number; label?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums',
        TONE_CLASSES[scoreTone(score)],
      )}
    >
      {label ?? formatScore(score)}
    </span>
  );
}
