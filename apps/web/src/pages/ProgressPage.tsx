/**
 * PROGRESS: how your interview practice is going, from spaced repetition per topic.
 *
 * Shows:
 *   - totals: interviews, answers, average score, topics due now
 *   - a weak-topic heatmap: one tile per section of your notes, coloured by average score
 *   - the score trend: average score per day
 *   - topics due for review (they come first in the next interview) and the weakest topics
 *
 * Example: "Design Patterns" tile in red at 4.5/10 -> next_question will pick its topics first
 * once they are due. Updates live when an interview records an answer.
 */
import type { ProgressResponse } from '@preppilot/shared';
import { CalendarClock, GraduationCap, MessageSquareText, Target } from 'lucide-react';
import { Link } from 'react-router';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useProgress } from '../api/queries';
import { StatCard } from '../components/StatCard';
import { TopicList } from '../components/TopicList';
import { formatScore, scoreTone, TONE_CLASSES, TONE_SWATCHES, type ScoreTone } from '../lib/score';

/** Topics listed in "Due for review" and "Weakest topics". */
const LIST_SIZE = 8;

/** The Progress page (see the header). */
export function ProgressPage() {
  const progress = useProgress();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Progress</h1>
        <p className="text-muted-foreground text-sm">
          Your scores per topic. Weak topics come back sooner; strong ones less and less often.
        </p>
      </header>

      {progress.error && <p className="text-destructive text-sm">{progress.error.message}</p>}
      {progress.isPending && <Skeleton className="h-64" />}
      {progress.data?.totals.answers === 0 && (
        <Card>
          <CardContent className="text-muted-foreground text-sm">
            No answers yet. Run a mock interview from Claude Code (see the{' '}
            <Link to="/interview" className="underline underline-offset-4">
              Interview
            </Link>{' '}
            page) and your progress will show here.
          </CardContent>
        </Card>
      )}
      {progress.data && progress.data.totals.answers > 0 && <ProgressView data={progress.data} />}
    </div>
  );
}

/** Everything on the page once there is at least one answer. */
function ProgressView({ data }: { data: ProgressResponse }) {
  // Soonest due first, so overdue topics lead the list (they show as "due now").
  const reviewQueue = [...data.topics]
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
    .slice(0, LIST_SIZE);

  return (
    <>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Totals">
        <StatCard label="Interviews" value={String(data.totals.interviews)} icon={GraduationCap} />
        <StatCard
          label="Answers"
          value={String(data.totals.answers)}
          hint={`${String(data.totals.topicsPracticed)} topics practised`}
          icon={MessageSquareText}
        />
        <StatCard
          label="Average score"
          value={data.totals.avgScore === null ? '—' : formatScore(data.totals.avgScore)}
          icon={Target}
        />
        <StatCard
          label="Due for review"
          value={String(data.totals.dueNow)}
          hint="topics"
          icon={CalendarClock}
        />
      </section>

      <Heatmap cells={data.heatmap} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Score trend</CardTitle>
            <CardDescription>Average score per day.</CardDescription>
          </CardHeader>
          <CardContent>
            <ScoreTrend trend={data.trend} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Due for review</CardTitle>
            <CardDescription>The next interview asks these first.</CardDescription>
          </CardHeader>
          <CardContent>
            <TopicList topics={reviewQueue} empty="Nothing practised yet." showDue />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Weakest topics</CardTitle>
          <CardDescription>Lowest average score first.</CardDescription>
        </CardHeader>
        <CardContent>
          <TopicList topics={data.topics.slice(0, LIST_SIZE)} empty="Nothing practised yet." />
        </CardContent>
      </Card>
    </>
  );
}

/** One row per repo, one tile per section of its notes, coloured by average score. */
function Heatmap({ cells }: { cells: ProgressResponse['heatmap'] }) {
  const repos = [...new Set(cells.map((c) => c.repo))];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Weak-topic heatmap</CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-3">
          Average score per section of your notes.
          <span className="flex items-center gap-2 text-xs">
            <LegendSwatch tone="weak" label="0-4" />
            <LegendSwatch tone="okay" label="5-6" />
            <LegendSwatch tone="strong" label="7-10" />
          </span>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {repos.map((repo) => (
          <div key={repo} className="space-y-2">
            <p className="text-muted-foreground text-xs font-medium">{repo}</p>
            <ul className="flex flex-wrap gap-2" aria-label={`${repo} sections`}>
              {cells
                .filter((c) => c.repo === repo)
                .map((cell) => (
                  <li
                    key={cell.section}
                    title={`${cell.section}: ${formatScore(cell.avgScore)} over ${String(cell.attempts)} answers in ${String(cell.topics)} topics`}
                    className={cn(
                      'rounded-md px-3 py-2 text-sm',
                      TONE_CLASSES[scoreTone(cell.avgScore)],
                    )}
                  >
                    <span className="block max-w-56 truncate font-medium">{cell.section}</span>
                    <span className="text-xs tabular-nums">
                      {formatScore(cell.avgScore)} · {cell.attempts}{' '}
                      {cell.attempts === 1 ? 'answer' : 'answers'}
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/** A small coloured square and its label, for the heatmap legend. */
function LegendSwatch({ tone, label }: { tone: ScoreTone; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span aria-hidden className={cn('size-3 rounded-sm', TONE_SWATCHES[tone])} />
      {label}
    </span>
  );
}

/** Line chart of the average score per day (0-10). */
function ScoreTrend({ trend }: { trend: ProgressResponse['trend'] }) {
  return (
    <div className="h-56" aria-label="Score trend chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={trend} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="day" tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
          <YAxis
            domain={[0, 10]}
            ticks={[0, 5, 10]}
            tick={{ fontSize: 12 }}
            stroke="var(--muted-foreground)"
          />
          <Tooltip
            formatter={(value) => [`${String(value)}/10`, 'Average']}
            contentStyle={{ background: 'var(--popover)', borderColor: 'var(--border)' }}
          />
          <Line
            type="monotone"
            dataKey="avgScore"
            stroke="var(--primary)"
            strokeWidth={2}
            dot={{ r: 3 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
