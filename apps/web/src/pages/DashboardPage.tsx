/**
 * DASHBOARD: what is indexed, how fresh it is, and whether everything is running.
 *
 * Shows: 4 numbers (repos, note chunks, videos, last sync), chunks per repo as bars, the
 * latest syncs, your weakest interview topics, and the system health card. Updates by itself
 * when a sync finishes or an interview records an answer.
 */
import { Clock, Database, FolderGit2, Video } from 'lucide-react';
import { Link } from 'react-router';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useProgress, useRepos, useStats, useSyncRuns } from '../api/queries';
import { HealthCard } from '../components/HealthCard';
import { StatCard } from '../components/StatCard';
import { RunStatusBadge } from '../components/SyncProgressPanel';
import { TopicList } from '../components/TopicList';
import { formatRelativeTime } from '../lib/format';

/** The Dashboard page (see the header). */
export function DashboardPage() {
  const stats = useStats();
  const repos = useRepos();
  const runs = useSyncRuns(5);
  const progress = useProgress();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-muted-foreground text-sm">Your notes index at a glance.</p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Index numbers">
        {stats.data ? (
          <>
            <StatCard label="Repos" value={String(stats.data.repos)} icon={FolderGit2} />
            <StatCard
              label="Note chunks"
              value={stats.data.noteChunks.toLocaleString()}
              hint={`from ${stats.data.documents.toLocaleString()} files`}
              icon={Database}
            />
            <StatCard
              label="Videos"
              value={String(stats.data.videos)}
              hint="YouTube titles"
              icon={Video}
            />
            <StatCard
              label="Last sync"
              value={formatRelativeTime(stats.data.lastSyncAt)}
              icon={Clock}
            />
          </>
        ) : stats.error ? (
          <p className="text-destructive text-sm">{stats.error.message}</p>
        ) : (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Chunks per repo</CardTitle>
            <CardDescription>How much of each repo is searchable.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {(repos.data ?? []).map((repo) => {
              const max = Math.max(...(repos.data ?? []).map((r) => r.chunkCount), 1);
              return (
                <div
                  key={repo.name}
                  className="grid grid-cols-[10rem_1fr_3rem] items-center gap-3 text-sm"
                >
                  <span className="truncate" title={repo.name}>
                    {repo.name}
                  </span>
                  <span className="bg-muted h-2 rounded-full">
                    <span
                      className="bg-primary block h-2 rounded-full"
                      style={{ width: `${(repo.chunkCount / max) * 100}%` }}
                    />
                  </span>
                  <span className="text-muted-foreground text-right tabular-nums">
                    {repo.chunkCount}
                  </span>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent syncs</CardTitle>
            <CardDescription>
              <Link to="/repos" className="underline-offset-4 hover:underline">
                See all on Repos & Sync
              </Link>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {(runs.data ?? []).map((run) => (
                <li key={run.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="truncate">{run.repo}</span>
                  <span className="text-muted-foreground flex items-center gap-3 text-xs whitespace-nowrap">
                    {run.filesChanged} files · {run.chunksEmbedded} embedded ·{' '}
                    {formatRelativeTime(run.startedAt)}
                    <RunStatusBadge status={run.status} />
                  </span>
                </li>
              ))}
              {runs.data?.length === 0 && (
                <li className="text-muted-foreground py-2">No syncs yet.</li>
              )}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Weakest topics</CardTitle>
          <CardDescription>
            From your mock interviews ·{' '}
            <Link to="/progress" className="underline-offset-4 hover:underline">
              See Progress
            </Link>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TopicList
            topics={(progress.data?.topics ?? []).slice(0, 5)}
            empty="No interview answers yet. Run /mcp__preppilot__mock-interview in Claude Code."
          />
        </CardContent>
      </Card>

      <HealthCard />
    </div>
  );
}
