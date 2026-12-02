/**
 * EVALS: how well search finds the right note, measured (Phase 5).
 *
 * evals.yaml lists questions whose answer in the notes is known. A run asks each one with every
 * search mode and records where the answer came back:
 *   hit@5   share of questions answered in the top 5
 *   MRR@10  1 / rank of the first correct result, averaged (1 = always first)
 *
 * Shows:
 *   - the latest result in one sentence, with a card per mode (the best one highlighted)
 *   - hit@5 per mode across runs (Recharts)
 *   - every run, with its progress while it runs (live, also when started with `pnpm evals`)
 *   - per question: the rank in each mode; click a question to see what came back instead
 *
 * URL: /evals shows the latest finished run's questions; /evals/4 shows run 4's.
 */
import type {
  EvalCaseResult,
  EvalModeScore,
  EvalRunSummary,
  EvalTarget,
  SearchMode,
} from '@preppilot/shared';
import { Check, ExternalLink, FlaskConical, Play, Trophy, TriangleAlert } from 'lucide-react';
import { Fragment, useState } from 'react';
import { NavLink, useParams } from 'react-router';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useEvalRun, useEvalRuns, useStartEvals } from '../api/queries';
import {
  bestMode,
  formatPercent,
  headline,
  MODE_COLORS,
  MODE_LABELS,
  questionsChanged,
  rankTone,
  trendData,
  type RankTone,
} from '../lib/evals';
import { formatRelativeTime } from '../lib/format';

/** Results shown per mode when a question is opened. */
const SHOWN_RESULTS = 5;
/** Colours of a rank badge: found in the top 5, found lower down, not found. */
const RANK_CLASSES: Record<RankTone, string> = {
  hit: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  low: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  miss: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
};

/** The Evals page (see the header). */
export function EvalsPage() {
  const { id } = useParams();
  const runs = useEvalRuns();
  const start = useStartEvals();
  const running = runs.data?.find((run) => run.status === 'running') ?? null;
  const latest = runs.data?.find((run) => run.status === 'success') ?? null;
  const selectedId = id ? Number(id) : (latest?.id ?? null);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Evals</h1>
          <p className="text-muted-foreground text-sm">
            How often search finds the right note, for the questions in evals.yaml.
          </p>
        </div>
        <Button
          onClick={() => {
            start.mutate({});
          }}
          disabled={running !== null || start.isPending}
        >
          <Play />
          {running ? 'Running…' : 'Run evals'}
        </Button>
      </header>

      {start.error && (
        <p role="alert" className="text-destructive text-sm whitespace-pre-line">
          {start.error.message}
        </p>
      )}
      {runs.error && <p className="text-destructive text-sm">{runs.error.message}</p>}
      {runs.isPending && <Skeleton className="h-40" />}
      {running && <RunningCard run={running} />}
      {runs.data?.length === 0 && <EmptyState />}

      {latest && <LatestResult run={latest} />}
      {runs.data && runs.data.some((run) => run.status === 'success') && (
        <TrendChart runs={runs.data} />
      )}
      {runs.data && runs.data.length > 0 && <RunList runs={runs.data} selectedId={selectedId} />}
      {selectedId !== null && <RunQuestions key={selectedId} id={selectedId} />}
    </div>
  );
}

/** How to run the first eval. */
function EmptyState() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FlaskConical aria-hidden className="size-4" />
          No eval runs yet
        </CardTitle>
        <CardDescription>
          Click Run evals, or run <code className="font-mono">pnpm evals</code> in a terminal. Each
          question in evals.yaml is asked with hybrid, vector-only and keyword-only search, and the
          results show up here live.
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

/** The progress bar of the run in progress. */
function RunningCard({ run }: { run: EvalRunSummary }) {
  const percent = run.total === 0 ? 0 : Math.round((run.done / run.total) * 100);
  return (
    <Card aria-label="Eval run in progress">
      <CardContent className="space-y-2">
        <p className="text-sm">
          Run #{run.id}: {run.done} of {run.total} searches ({run.caseCount} questions ×{' '}
          {run.modes.length} modes)
        </p>
        <Progress value={percent} aria-label="Eval progress" />
      </CardContent>
    </Card>
  );
}

/** The latest finished run: one sentence and a card per mode. */
function LatestResult({ run }: { run: EvalRunSummary }) {
  const best = bestMode(run.scores);
  return (
    <section aria-label="Latest result" className="space-y-3">
      <p className="text-lg font-medium">{headline(run.scores)}</p>
      <p className="text-muted-foreground text-xs">
        Run #{run.id} · {formatRelativeTime(run.startedAt)} · {run.caseCount} questions ·{' '}
        {run.chunkCount} chunks indexed
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        {run.scores.map((score) => (
          <ModeCard key={score.mode} score={score} best={score.mode === best?.mode} />
        ))}
      </div>
    </section>
  );
}

/** One mode's hit@5, MRR and questions found. */
function ModeCard({ score, best }: { score: EvalModeScore; best: boolean }) {
  return (
    <Card className={cn(best && 'border-primary')} aria-label={`${MODE_LABELS[score.mode]} score`}>
      <CardContent>
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <span
            aria-hidden
            className="size-2.5 rounded-full"
            style={{ background: MODE_COLORS[score.mode] }}
          />
          {MODE_LABELS[score.mode]}
          {best && (
            <Badge variant="secondary" className="ml-auto gap-1">
              <Trophy aria-hidden className="size-3" />
              Best
            </Badge>
          )}
        </p>
        <p className="mt-1 text-2xl font-semibold tabular-nums">{formatPercent(score.hitAt5)}</p>
        <p className="text-muted-foreground mt-1 text-xs tabular-nums">
          hit@5 · {score.hits}/{score.cases} found · MRR {score.mrr.toFixed(3)}
        </p>
      </CardContent>
    </Card>
  );
}

/** hit@5 of each mode across finished runs. */
function TrendChart({ runs }: { runs: EvalRunSummary[] }) {
  const data = trendData(runs);
  const modes = (Object.keys(MODE_LABELS) as SearchMode[]).filter((mode) =>
    data.some((point) => point[mode] !== undefined),
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>hit@5 across runs</CardTitle>
        <CardDescription>
          Share of questions answered in the top 5, per search mode.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-56" aria-label="hit@5 trend chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="run" tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
              <YAxis
                domain={[0, 100]}
                ticks={[0, 50, 100]}
                unit="%"
                tick={{ fontSize: 12 }}
                stroke="var(--muted-foreground)"
              />
              <Tooltip
                formatter={(value, name) => [`${String(value)}%`, MODE_LABELS[name as SearchMode]]}
                contentStyle={{ background: 'var(--popover)', borderColor: 'var(--border)' }}
              />
              <Legend formatter={(value: string) => MODE_LABELS[value as SearchMode]} />
              {modes.map((mode) => (
                <Line
                  key={mode}
                  type="monotone"
                  dataKey={mode}
                  stroke={MODE_COLORS[mode]}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

/** Every run, newest first; a click shows its questions below. */
function RunList({ runs, selectedId }: { runs: EvalRunSummary[]; selectedId: number | null }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Runs</CardTitle>
        <CardDescription>hit@5 per mode. Click a run to see its questions.</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="divide-y text-sm" aria-label="Eval runs">
          {runs.map((run, index) => (
            <li key={run.id}>
              <NavLink
                to={`/evals/${String(run.id)}`}
                className={cn(
                  'flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md px-2 py-2',
                  run.id === selectedId ? 'bg-muted' : 'hover:bg-muted/60',
                )}
              >
                <span className="font-medium">#{run.id}</span>
                <span className="text-muted-foreground text-xs">
                  {formatRelativeTime(run.startedAt)} ·{' '}
                  {run.trigger === 'cli' ? 'pnpm evals' : 'web'} · {run.caseCount} questions
                </span>
                {questionsChanged(runs, index) && (
                  <Badge
                    variant="outline"
                    title="This run asked different questions from the one before it"
                  >
                    questions changed
                  </Badge>
                )}
                <span className="ml-auto flex flex-wrap gap-3 tabular-nums">
                  {run.status === 'success' &&
                    run.scores.map((score) => (
                      <span key={score.mode}>
                        <span className="text-muted-foreground">{MODE_LABELS[score.mode]}</span>{' '}
                        {formatPercent(score.hitAt5)}
                      </span>
                    ))}
                  {run.status === 'running' && (
                    <span className="text-muted-foreground">running…</span>
                  )}
                  {run.status === 'failed' && (
                    <span className="text-destructive flex items-center gap-1">
                      <TriangleAlert aria-hidden className="size-3" />
                      {run.error ?? 'failed'}
                    </span>
                  )}
                </span>
              </NavLink>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

/** One run's questions: the rank in each mode, and what came back when opened. */
function RunQuestions({ id }: { id: number }) {
  const run = useEvalRun(id);
  const [openCase, setOpenCase] = useState<string | null>(null);

  if (run.error) return <p className="text-destructive text-sm">{run.error.message}</p>;
  if (!run.data) return <Skeleton className="h-64" />;
  const { modes, results } = run.data;
  // caseId -> its results, one per mode, in the order the questions were asked.
  const byCase = new Map<string, EvalCaseResult[]>();
  for (const result of results)
    byCase.set(result.caseId, [...(byCase.get(result.caseId) ?? []), result]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Questions in run #{id}</CardTitle>
        <CardDescription>
          Rank of the first correct result per mode (— = not in the top 10). Click a question to see
          what came back.
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-sm" aria-label="Questions">
          <thead>
            <tr className="text-muted-foreground border-b text-left text-xs">
              <th className="py-2 pr-4 font-medium">Question</th>
              {modes.map((mode) => (
                <th key={mode} className="px-2 py-2 text-center font-medium">
                  {MODE_LABELS[mode]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...byCase.entries()].map(([caseId, caseResults]) => {
              const open = openCase === caseId;
              return (
                <Fragment key={caseId}>
                  <tr className="border-b">
                    <td className="py-2 pr-4">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => {
                          setOpenCase(open ? null : caseId);
                        }}
                        className="text-left hover:underline"
                      >
                        {caseResults[0]?.question}
                      </button>
                    </td>
                    {modes.map((mode) => (
                      <td key={mode} className="px-2 py-2 text-center">
                        <RankBadge rank={caseResults.find((r) => r.mode === mode)?.rank ?? null} />
                      </td>
                    ))}
                  </tr>
                  {open && (
                    <tr className="border-b">
                      <td colSpan={modes.length + 1} className="bg-muted/40 p-3">
                        <CaseDetails results={caseResults} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

/** "1".."10" coloured by how good the rank is, or "—" when not found. */
function RankBadge({ rank }: { rank: number | null }) {
  return (
    <span
      className={cn(
        'inline-block min-w-8 rounded px-1.5 py-0.5 text-xs font-medium tabular-nums',
        RANK_CLASSES[rankTone(rank)],
      )}
    >
      {rank === null ? '—' : String(rank)}
    </span>
  );
}

/** The expected answer and each mode's top results for one question. */
function CaseDetails({ results }: { results: EvalCaseResult[] }) {
  const expected = results[0]?.expected ?? [];
  return (
    <div className="space-y-3">
      <p className="text-xs">
        <span className="text-muted-foreground">Expected: </span>
        {expected.map(describeTarget).join(' or ')}
      </p>
      <div className="grid gap-4 lg:grid-cols-3">
        {results.map((result) => (
          <div key={result.mode} className="min-w-0 space-y-1">
            <p className="text-xs font-medium">{MODE_LABELS[result.mode]}</p>
            <ol className="space-y-1 text-xs">
              {result.results.slice(0, SHOWN_RESULTS).map((hit) => (
                <li key={hit.rank} className="flex items-start gap-1.5">
                  <span className="text-muted-foreground w-4 shrink-0 tabular-nums">
                    {hit.rank}.
                  </span>
                  {hit.relevant && (
                    <Check aria-label="correct" className="size-3.5 shrink-0 text-emerald-600" />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate">{hit.headingPath.at(-1) ?? hit.label}</span>
                    <span className="text-muted-foreground block truncate">{hit.label}</span>
                  </span>
                  {hit.url && (
                    <a
                      href={hit.url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Open on GitHub"
                      className="text-muted-foreground hover:text-foreground ml-auto shrink-0"
                    >
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </li>
              ))}
              {result.results.length === 0 && <li className="text-muted-foreground">No results</li>}
            </ol>
          </div>
        ))}
      </div>
    </div>
  );
}

/** "repo/path › section", the way evals.yaml names an expected answer. */
function describeTarget(target: EvalTarget): string {
  const section = target.section ? ` › ${target.section}` : '';
  return `${target.repo}/${target.path}${section}`;
}
