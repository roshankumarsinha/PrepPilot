/**
 * A React hook: "give me the latest health report, and refresh it every 10 seconds".
 *
 * Example: const { data, error, isPending, refetch } = useHealth();
 */
import { useQuery } from '@tanstack/react-query';
import { fetchHealth } from './health';

/** How often the health card asks again. */
export const HEALTH_REFRESH_MS = 10_000;

/** Polls the API health endpoint so the page reflects the database going up or down. */
export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => fetchHealth(signal),
    refetchInterval: HEALTH_REFRESH_MS,
    retry: false,
  });
}
