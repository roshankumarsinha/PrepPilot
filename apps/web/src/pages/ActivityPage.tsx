/**
 * ACTIVITY: every tool call Claude makes, live, grouped by session.
 *
 * A session is one Claude Code / Desktop connection, or one question on the Ask page. New
 * calls appear at the top the moment they happen (they arrive over GET /events), even when
 * Claude Code is running in another window.
 *
 * Example row: 10:42:07  search_notes  { query: "consistent hashing" }
 *              "8 results, top: Consistency in System Design"  92 ms  ok
 */
import type { AgentEvent } from '@preppilot/shared';
import { Bot, CircleCheck, CircleX } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAgentEvents } from '../api/queries';
import { formatArgs, groupBySession } from '../lib/activity';
import { formatRelativeTime } from '../lib/format';
import { useLiveEvents } from '../live/live-events-context';

/** Readable names for the programs that call the tools. */
const CLIENT_NAMES: Record<string, string> = {
  'claude-code': 'Claude Code',
  'claude-ai': 'Claude Desktop',
  'preppilot-web': 'Ask page (Claude API)',
};

/** The Activity page (see the header). */
export function ActivityPage() {
  const events = useAgentEvents();
  const { connected } = useLiveEvents();
  const sessions = groupBySession(events.data ?? []);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Activity</h1>
        <p className="text-muted-foreground text-sm">
          Every tool call Claude makes on your notes, as it happens
          {connected ? '' : ' (live updates are off)'}.
        </p>
      </header>

      {events.error && <p className="text-destructive text-sm">{events.error.message}</p>}
      {events.data?.length === 0 && (
        <Card>
          <CardContent className="text-muted-foreground space-y-1 text-sm">
            <p>No tool calls yet.</p>
            <p>
              Ask Claude Code something about your notes from the PrepPilot folder (for example
              "What do my notes say about consistent hashing?"), or use the Ask page. The calls will
              appear here live.
            </p>
          </CardContent>
        </Card>
      )}

      {sessions.map((session) => (
        <Card key={session.id} aria-label={`Session ${session.id}`}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bot aria-hidden className="size-4" />
              {CLIENT_NAMES[session.client ?? ''] ?? session.client ?? 'Unknown client'}
            </CardTitle>
            <CardDescription>
              {session.calls.length} {session.calls.length === 1 ? 'call' : 'calls'} · last{' '}
              {formatRelativeTime(session.lastAt)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="divide-y">
              {session.calls.map((call) => (
                <CallRow key={call.id} call={call} />
              ))}
            </ol>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/** One tool call: time, tool, arguments, result (or error), duration, status. */
function CallRow({ call }: { call: AgentEvent }) {
  return (
    <li className="grid grid-cols-[auto_1fr_auto] items-start gap-x-3 gap-y-1 py-2 text-sm">
      <time
        className="text-muted-foreground font-mono text-xs tabular-nums"
        dateTime={call.createdAt}
      >
        {new Date(call.createdAt).toLocaleTimeString()}
      </time>
      <div className="min-w-0 space-y-0.5">
        <p className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="font-mono">
            {call.tool}
          </Badge>
          <code className="text-muted-foreground truncate font-mono text-xs">
            {formatArgs(call.args)}
          </code>
        </p>
        <p className={call.status === 'error' ? 'text-destructive' : 'text-muted-foreground'}>
          {call.status === 'error' ? call.error : call.resultSummary}
        </p>
      </div>
      <span className="text-muted-foreground flex items-center gap-1 text-xs tabular-nums whitespace-nowrap">
        {call.latencyMs} ms
        {call.status === 'ok' ? (
          <CircleCheck aria-label="ok" className="size-4 text-emerald-600" />
        ) : (
          <CircleX aria-label="error" className="text-destructive size-4" />
        )}
      </span>
    </li>
  );
}
