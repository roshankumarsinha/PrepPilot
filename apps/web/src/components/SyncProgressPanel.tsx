/**
 * Live progress of the current (or last) sync, one row per repo, driven by GET /events.
 *
 * Example while syncing:
 *   DSA                    running   ███████░░░  220 / 319 files
 *   Some-Important-Concepts done      1 file changed · 1 embedded
 *   NodeJs                 waiting
 */
import { CircleCheck, CircleX, Clock, LoaderCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { formatRelativeTime } from '../lib/format';
import type { RepoProgress } from '../live/sync-progress';
import { useLiveEvents } from '../live/live-events-context';

/** The live progress card; hidden until the first sync event arrives. */
export function SyncProgressPanel() {
  const { sync } = useLiveEvents();
  if (sync.repos.length === 0) return null;

  const finished = sync.repos.filter((r) => r.state === 'done' || r.state === 'failed').length;
  return (
    <Card aria-live="polite">
      <CardHeader>
        <CardTitle>{sync.active ? 'Syncing…' : 'Last sync'}</CardTitle>
        <CardDescription>
          {sync.active
            ? `${finished} of ${sync.repos.length} repos done`
            : `Finished ${formatRelativeTime(sync.finishedAt)}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {sync.repos.map((repo) => (
          <RepoProgressRow key={repo.repo} repo={repo} />
        ))}
      </CardContent>
    </Card>
  );
}

/** One repo: icon, name, progress bar (while running) and a status text. */
function RepoProgressRow({ repo }: { repo: RepoProgress }) {
  const percent =
    repo.total === 0
      ? repo.state === 'done'
        ? 100
        : 0
      : Math.round((repo.done / repo.total) * 100);
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 text-sm sm:grid-cols-[14rem_1fr_auto]">
      <span className="flex min-w-0 items-center gap-2 font-medium">
        <span className="shrink-0">
          <StateIcon state={repo.state} />
        </span>
        <span className="truncate" title={repo.repo}>
          {repo.repo}
        </span>
      </span>
      <span className="order-last col-span-2 sm:order-none sm:col-span-1">
        {repo.state === 'running' && repo.total > 0 ? (
          <Progress value={percent} aria-label={`${repo.repo} progress`} />
        ) : repo.state === 'failed' ? (
          <span className="text-destructive text-xs">{repo.error}</span>
        ) : null}
      </span>
      <span className="text-muted-foreground text-xs tabular-nums">{progressText(repo)}</span>
    </div>
  );
}

/** Right-hand status text, e.g. "120 / 319 files" or "1 file changed - 1 embedded". */
function progressText(repo: RepoProgress): string {
  switch (repo.state) {
    case 'waiting':
      return 'waiting';
    case 'running':
      return repo.total > 0 ? `${repo.done} / ${repo.total} files` : 'fetching…';
    case 'failed':
      return 'failed';
    case 'done':
      return repo.filesChanged === 0
        ? 'no changes'
        : `${repo.filesChanged} ${repo.filesChanged === 1 ? 'file' : 'files'} changed · ${repo.chunksEmbedded} embedded`;
  }
}

/** Clock (waiting), spinner (running), tick (done) or cross (failed). */
function StateIcon({ state }: { state: RepoProgress['state'] }) {
  switch (state) {
    case 'waiting':
      return <Clock aria-label="waiting" className="text-muted-foreground size-4" />;
    case 'running':
      return <LoaderCircle aria-label="running" className="size-4 animate-spin" />;
    case 'done':
      return <CircleCheck aria-label="done" className="size-4 text-emerald-600" />;
    case 'failed':
      return <CircleX aria-label="failed" className="text-destructive size-4" />;
  }
}

/** Small status pill used in the sync log. */
export function RunStatusBadge({ status }: { status: 'running' | 'success' | 'failed' }) {
  const variant =
    status === 'failed' ? 'destructive' : status === 'running' ? 'secondary' : 'outline';
  return <Badge variant={variant}>{status}</Badge>;
}
