/**
 * Data hooks for the pages, built on TanStack Query (caching, refetching, loading states).
 *
 * Query keys are listed in one place so live events can refresh exactly the right data,
 * e.g. when a sync finishes: queryKeys.repos, queryKeys.stats and queryKeys.syncRuns.
 */
import {
  AgentEventSchema,
  AskResponseSchema,
  AskStatusSchema,
  EvalRunDetailSchema,
  EvalRunSummarySchema,
  EvalStartedSchema,
  IndexStatsSchema,
  InterviewDetailSchema,
  InterviewSummarySchema,
  ProgressResponseSchema,
  RepoSummarySchema,
  RoundSchema,
  SearchResponseSchema,
  SyncRunSchema,
  SyncStartedSchema,
  type SearchKind,
  type SearchMode,
  type StartEvals,
} from '@preppilot/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, postJson } from './client';

/** Cache keys for TanStack Query; refreshing a key re-fetches that data on every page using it. */
export const queryKeys = {
  stats: ['stats'] as const,
  repos: ['repos'] as const,
  syncRuns: ['sync-runs'] as const,
  search: (params: SearchParams) => ['search', params] as const,
  agentEvents: ['agent-events'] as const,
  askStatus: ['ask-status'] as const,
  /** Every interview query starts with this, so one refresh covers the list and each interview. */
  interviews: ['interviews'] as const,
  interview: (id: number) => ['interviews', id] as const,
  rounds: ['rounds'] as const,
  progress: ['progress'] as const,
  /** Every eval query starts with this, so one refresh covers the list and each run. */
  evalRuns: ['eval-runs'] as const,
  evalRun: (id: number) => ['eval-runs', id] as const,
};

/** The latest eval runs, newest first (GET /evals/runs). */
export function useEvalRuns() {
  return useQuery({
    queryKey: queryKeys.evalRuns,
    queryFn: ({ signal }) => getJson('/evals/runs?limit=50', EvalRunSummarySchema.array(), signal),
  });
}

/** One eval run with every question's results (GET /evals/runs/:id). */
export function useEvalRun(id: number | null) {
  return useQuery({
    queryKey: queryKeys.evalRun(id ?? 0),
    queryFn: ({ signal }) => getJson(`/evals/runs/${String(id)}`, EvalRunDetailSchema, signal),
    enabled: id !== null,
  });
}

/** Starts an eval run in the background (POST /evals/run); progress then arrives live. */
export function useStartEvals() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: StartEvals = {}) => postJson('/evals/run', EvalStartedSchema, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.evalRuns }),
  });
}

/** The latest mock interviews, newest first (GET /interviews). */
export function useInterviews() {
  return useQuery({
    queryKey: queryKeys.interviews,
    queryFn: ({ signal }) =>
      getJson('/interviews?limit=50', InterviewSummarySchema.array(), signal),
  });
}

/** One whole interview: transcript, sources and tool calls (GET /interviews/:id). */
export function useInterview(id: number | null) {
  return useQuery({
    queryKey: queryKeys.interview(id ?? 0),
    queryFn: ({ signal }) => getJson(`/interviews/${String(id)}`, InterviewDetailSchema, signal),
    enabled: id !== null,
  });
}

/** The interview rounds from repos.yaml (GET /interviews/rounds). */
export function useRounds() {
  return useQuery({
    queryKey: queryKeys.rounds,
    queryFn: ({ signal }) => getJson('/interviews/rounds', RoundSchema.array(), signal),
  });
}

/** Spaced-repetition state, heatmap and score trend (GET /progress). */
export function useProgress() {
  return useQuery({
    queryKey: queryKeys.progress,
    queryFn: ({ signal }) => getJson('/progress', ProgressResponseSchema, signal),
  });
}

/** The latest tool calls by Claude (GET /agent-events); new ones are added live. */
export function useAgentEvents() {
  return useQuery({
    queryKey: queryKeys.agentEvents,
    queryFn: ({ signal }) => getJson('/agent-events?limit=200', AgentEventSchema.array(), signal),
  });
}

/** Whether the in-app agent can be used (it needs ANTHROPIC_API_KEY in .env). */
export function useAskStatus() {
  return useQuery({
    queryKey: queryKeys.askStatus,
    queryFn: ({ signal }) => getJson('/ask/status', AskStatusSchema, signal),
  });
}

/** Asks the in-app agent one question (POST /ask). */
export function useAsk() {
  return useMutation({
    mutationFn: (question: string) => postJson('/ask', AskResponseSchema, { question }),
  });
}

/** Dashboard numbers (GET /stats). */
export function useStats() {
  return useQuery({
    queryKey: queryKeys.stats,
    queryFn: ({ signal }) => getJson('/stats', IndexStatsSchema, signal),
  });
}

/** Every repo with its indexed commit and counts (GET /repos). */
export function useRepos() {
  return useQuery({
    queryKey: queryKeys.repos,
    queryFn: ({ signal }) => getJson('/repos', RepoSummarySchema.array(), signal),
  });
}

/** The last `limit` rows of the sync log (GET /sync/runs). */
export function useSyncRuns(limit = 20) {
  return useQuery({
    queryKey: [...queryKeys.syncRuns, limit],
    queryFn: ({ signal }) => getJson(`/sync/runs?limit=${limit}`, SyncRunSchema.array(), signal),
  });
}

/** Starts a sync of every repo (no argument) or of one repo. Answers right away (202). */
export function useStartSync() {
  return useMutation({
    mutationFn: (repo?: string) =>
      postJson(repo ? `/sync/${encodeURIComponent(repo)}` : '/sync', SyncStartedSchema),
  });
}

/** Everything that defines one search; also its cache key. */
export interface SearchParams {
  q: string;
  mode: SearchMode;
  kind: SearchKind;
  repo: string | null;
}

/** Runs a search whenever the question or a filter changes (nothing for an empty question). */
export function useSearch(params: SearchParams) {
  return useQuery({
    queryKey: queryKeys.search(params),
    queryFn: ({ signal }) =>
      getJson(`/search?${searchQueryString(params)}`, SearchResponseSchema, signal),
    enabled: params.q.trim() !== '',
    // Keep showing the old results while new ones load, instead of flashing a spinner.
    placeholderData: keepPreviousData,
  });
}

/** Example: { q: 'bloom filter', mode: 'hybrid', kind: 'all', repo: 'DSA' } -> q=bloom+filter&mode=hybrid&kind=all&repo=DSA */
export function searchQueryString({ q, mode, kind, repo }: SearchParams): string {
  const params = new URLSearchParams({ q: q.trim(), mode, kind, limit: '20' });
  if (repo) params.set('repo', repo);
  return params.toString();
}

/** Used by live events: refresh everything a finished sync may have changed. */
export function useRefreshIndexData() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: queryKeys.repos }),
      client.invalidateQueries({ queryKey: queryKeys.stats }),
      client.invalidateQueries({ queryKey: queryKeys.syncRuns }),
      client.invalidateQueries({ queryKey: ['search'] }),
    ]);
}
