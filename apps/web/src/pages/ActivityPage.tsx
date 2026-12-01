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
import { Bot } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAgentEvents } from '../api/queries';
import { ToolCallRow } from '../components/ToolCallRow';
import { groupBySession } from '../lib/activity';
import { clientName } from '../lib/clients';
import { formatRelativeTime } from '../lib/format';
import { useLiveEvents } from '../live/live-events-context';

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
              {clientName(session.client)}
            </CardTitle>
            <CardDescription>
              {session.calls.length} {session.calls.length === 1 ? 'call' : 'calls'} · last{' '}
              {formatRelativeTime(session.lastAt)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="divide-y">
              {session.calls.map((call) => (
                <ToolCallRow key={call.id} call={call} />
              ))}
            </ol>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
