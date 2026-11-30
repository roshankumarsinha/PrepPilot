/**
 * What the live-events connection knows, shared with every page (see LiveEventsProvider).
 *
 * Example: const { connected, sync } = useLiveEvents();
 *   connected -> the green "Live updates on" dot
 *   sync      -> per-repo progress of the current or last sync
 */
import { createContext, useContext } from 'react';
import { initialSyncProgress, type SyncProgress } from './sync-progress';

export interface LiveEvents {
  /** Whether the event stream is connected right now. */
  connected: boolean;
  sync: SyncProgress;
}

export const LiveEventsContext = createContext<LiveEvents>({
  connected: false,
  sync: initialSyncProgress,
});

export function useLiveEvents(): LiveEvents {
  return useContext(LiveEventsContext);
}
