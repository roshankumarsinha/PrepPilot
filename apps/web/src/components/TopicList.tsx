/**
 * A short list of practised topics with their score, used for "Weakest topics" (Dashboard and
 * Progress) and "Due for review" (Progress).
 *
 * Example row: Design Patterns > Singleton · namaste-frontend-system-design · due tomorrow · 4.5/10
 */
import type { TopicProgress } from '@preppilot/shared';
import { formatDue } from '../lib/format';
import { ScoreBadge } from './ScoreBadge';

/** The topics as rows; `empty` is shown when there are none. */
export function TopicList({
  topics,
  empty,
  showDue = false,
}: {
  topics: TopicProgress[];
  empty: string;
  /** Show when each topic is due instead of how many answers it has. */
  showDue?: boolean;
}) {
  if (topics.length === 0) return <p className="text-muted-foreground text-sm">{empty}</p>;
  return (
    <ul className="divide-y text-sm">
      {topics.map((topic) => (
        <li key={`${topic.repo}/${topic.topic}`} className="flex items-center gap-3 py-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate" title={topic.topic}>
              {topic.topic}
            </span>
            <span className="text-muted-foreground block truncate text-xs">
              {topic.repo} ·{' '}
              {showDue
                ? `due ${formatDue(topic.dueAt)}`
                : `${String(topic.attempts)} ${topic.attempts === 1 ? 'answer' : 'answers'}`}
            </span>
          </span>
          <ScoreBadge score={topic.avgScore} />
        </li>
      ))}
    </ul>
  );
}
