/**
 * REPOS & SYNC: every notes repo, a "Sync" button, live progress and the sync log.
 *
 * Clicking "Sync all" calls POST /sync (it answers immediately), then the live progress
 * panel fills in from GET /events. When the sync finishes, the table and the log refresh by
 * themselves. If a sync is already running (e.g. the 15-minute timer), the button shows
 * "A sync is already running" instead.
 */
import { ExternalLink, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useRepos, useStartSync, useSyncRuns } from '../api/queries';
import { RunStatusBadge, SyncProgressPanel } from '../components/SyncProgressPanel';
import { formatRelativeTime, githubRepoUrl, shortSha } from '../lib/format';
import { useLiveEvents } from '../live/live-events-context';

/** The Repos & Sync page (see the header). */
export function ReposPage() {
  const repos = useRepos();
  const runs = useSyncRuns(20);
  const startSync = useStartSync();
  const { sync } = useLiveEvents();
  const busy = sync.active || startSync.isPending;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Repos & Sync</h1>
          <p className="text-muted-foreground text-sm">
            Notes repos from repos.yaml. A sync re-embeds only what changed.
          </p>
        </div>
        <Button
          onClick={() => {
            startSync.mutate(undefined);
          }}
          disabled={busy}
        >
          <RefreshCw className={busy ? 'animate-spin' : undefined} />
          {sync.active ? 'Syncing…' : 'Sync all'}
        </Button>
      </header>

      {startSync.error && (
        <p role="alert" className="text-destructive text-sm">
          {startSync.error.message}
        </p>
      )}

      <SyncProgressPanel />

      <Card>
        <CardHeader>
          <CardTitle>Repos</CardTitle>
          <CardDescription>
            The commit each repo is indexed at, and how much of it is searchable.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {repos.error && <p className="text-destructive text-sm">{repos.error.message}</p>}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Repo</TableHead>
                <TableHead>Indexed commit</TableHead>
                <TableHead>Last sync</TableHead>
                <TableHead className="text-right">Files</TableHead>
                <TableHead className="text-right">Chunks</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(repos.data ?? []).map((repo) => {
                const github = githubRepoUrl(repo.url);
                return (
                  <TableRow key={repo.name}>
                    <TableCell className="font-medium">
                      {github ? (
                        <a
                          href={github}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:underline"
                        >
                          {repo.name}
                          <ExternalLink aria-hidden className="size-3" />
                        </a>
                      ) : (
                        repo.name
                      )}
                      <span className="text-muted-foreground block text-xs font-normal">
                        {repo.branch}
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {github && repo.lastIndexedSha ? (
                        <a
                          href={`${github}/commit/${repo.lastIndexedSha}`}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:underline"
                        >
                          {shortSha(repo.lastIndexedSha)}
                        </a>
                      ) : (
                        shortSha(repo.lastIndexedSha)
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatRelativeTime(repo.lastSyncedAt)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{repo.documentCount}</TableCell>
                    <TableCell className="text-right tabular-nums">{repo.chunkCount}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          startSync.mutate(repo.name);
                        }}
                        aria-label={`Sync ${repo.name}`}
                      >
                        Sync
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sync log</CardTitle>
          <CardDescription>The last 20 syncs, newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Repo</TableHead>
                <TableHead>Commits</TableHead>
                <TableHead className="text-right">Files</TableHead>
                <TableHead className="text-right">Chunks + / −</TableHead>
                <TableHead className="text-right">Embedded</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(runs.data ?? []).map((run) => (
                <TableRow key={run.id}>
                  <TableCell className="text-muted-foreground whitespace-nowrap">
                    {formatRelativeTime(run.startedAt)}
                    <span className="block text-xs">{run.trigger}</span>
                  </TableCell>
                  <TableCell>{run.repo}</TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">
                    {shortSha(run.fromSha)} → {shortSha(run.toSha)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{run.filesChanged}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    +{run.chunksAdded} / −{run.chunksRemoved}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{run.chunksEmbedded}</TableCell>
                  <TableCell>
                    <RunStatusBadge status={run.status} />
                    {run.error && (
                      <span className="text-destructive block text-xs">{run.error}</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
