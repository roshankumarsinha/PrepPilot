/**
 * Opens ONE connection to GET /events for the whole app and shares what it hears.
 *
 * Why at the top of the app: the sync progress must survive moving between pages. Start a
 * sync on "Repos & Sync", open "Search", come back: the progress is still there.
 *
 * It also adds each tool call by Claude to the activity feed as it happens, refreshes an open
 * interview at every step, moves the progress bar of an eval run, and refreshes data when
 * something finishes, so the repo table, the dashboard numbers, the sync log and the eval
 * scores update by themselves.
 */
import { AppEventSchema, type AgentEvent, type EvalRunSummary } from '@preppilot/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { API_BASE } from '../api/client';
import { queryKeys, useRefreshIndexData } from '../api/queries';
import { LiveEventsContext } from './live-events-context';
import { applyEvent, initialSyncProgress } from './sync-progress';

/** Opens the event stream once and shares connection state and sync progress with the app. */
export function LiveEventsProvider({ children }: { children: ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [sync, dispatch] = useReducer(applyEvent, initialSyncProgress);
  // Kept in a ref so the connection below is opened once, not on every render.
  const refresh = useRef(useRefreshIndexData());
  const queryClient = useRef(useQueryClient());

  useEffect(() => {
    // EventSource reconnects by itself if the API restarts.
    const source = new EventSource(`${API_BASE}/events`);
    source.onopen = () => {
      setConnected(true);
    };
    source.onerror = () => {
      setConnected(false);
    };
    source.onmessage = (message: MessageEvent<string>) => {
      const parsed = AppEventSchema.safeParse(safeJson(message.data));
      if (!parsed.success) return;
      dispatch(parsed.data);
      // A tool call by Claude: put it at the top of the activity feed, no refetch needed.
      if (parsed.data.type === 'agent.tool_called') {
        const call = parsed.data.event;
        queryClient.current.setQueryData<AgentEvent[]>(queryKeys.agentEvents, (old) =>
          old?.some((e) => e.id === call.id) ? old : [call, ...(old ?? [])],
        );
      }
      // An interview changed, or a sync made old questions out of date: refetch interviews
      // (the list and any open one) and the progress numbers.
      if (parsed.data.type === 'interview.updated' || parsed.data.type === 'questions.stale') {
        void queryClient.current.invalidateQueries({ queryKey: queryKeys.interviews });
        void queryClient.current.invalidateQueries({ queryKey: queryKeys.progress });
      }
      // An eval run asked one more question: move its progress bar without a refetch.
      if (parsed.data.type === 'evals.progress') {
        const { runId, done } = parsed.data;
        const runs = queryClient.current.getQueryData<EvalRunSummary[]>(queryKeys.evalRuns);
        if (runs?.some((run) => run.id === runId)) {
          queryClient.current.setQueryData<EvalRunSummary[]>(queryKeys.evalRuns, (old) =>
            old?.map((run) => (run.id === runId ? { ...run, done } : run)),
          );
        } else {
          void queryClient.current.invalidateQueries({ queryKey: queryKeys.evalRuns });
        }
      }
      // An eval run finished: refetch the runs (scores) and any open run (its results).
      if (parsed.data.type === 'evals.finished') {
        void queryClient.current.invalidateQueries({ queryKey: queryKeys.evalRuns });
      }
      if (['sync.repo.finished', 'sync.finished', 'videos.finished'].includes(parsed.data.type)) {
        void refresh.current();
      }
    };
    return () => {
      source.close();
    };
  }, []);

  const value = useMemo(() => ({ connected, sync }), [connected, sync]);
  return <LiveEventsContext.Provider value={value}>{children}</LiveEventsContext.Provider>;
}

/** Parses JSON, or returns null for anything that is not valid JSON. */
function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
