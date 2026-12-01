/**
 * One tool call by Claude: time, tool, arguments, result (or error), duration and status.
 * Used by the Activity page and by an interview's timeline.
 *
 * Example: 10:42:07  search_notes  query: "consistent hashing"
 *          "8 results, top: Consistency in System Design"  92 ms  ok
 */
import type { AgentEvent } from '@preppilot/shared';
import { CircleCheck, CircleX } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatArgs } from '../lib/activity';

/** One row of a tool-call list (render inside an <ol> or <ul>). */
export function ToolCallRow({ call }: { call: AgentEvent }) {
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
