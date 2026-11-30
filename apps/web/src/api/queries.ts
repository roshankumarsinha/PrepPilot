/**
 * Data hooks for the pages, built on TanStack Query (caching, refetching, loading states).
 *
 * Query keys are listed in one place so live events can refresh exactly the right data,
 * e.g. when a sync finishes: queryKeys.repos, queryKeys.stats and queryKeys.syncRuns.
 */
import {
  IndexStatsSchema,
  RepoSummarySchema,
  SearchResponseSchema,
  SyncRunSchema,
  SyncStartedSchema,
  type SearchKind,
  type SearchMode,
} from '@preppilot/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, postJson } from './client';

export const queryKeys = {
  stats: ['stats'] as const,
  repos: ['repos'] as const,
  syncRuns: ['sync-runs'] as const,
  search: (params: SearchParams) => ['search', params] as const,
};

export function useStats() {
  return useQuery({
    queryKey: queryKeys.stats,
    queryFn: ({ signal }) => getJson('/stats', IndexStatsSchema, signal),
  });
}

export function useRepos() {
  return useQuery({
    queryKey: queryKeys.repos,
    queryFn: ({ signal }) => getJson('/repos', RepoSummarySchema.array(), signal),
  });
}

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

export interface SearchParams {
  q: string;
  mode: SearchMode;
  kind: SearchKind;
  repo: string | null;
}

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
