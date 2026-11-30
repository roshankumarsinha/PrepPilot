/**
 * ENTRY POINT of the web app.
 *
 * Wraps every page in:
 *   QueryClientProvider  -> TanStack Query: fetches API data, caches and refreshes it
 *   LiveEventsProvider   -> one connection to GET /events (live sync progress)
 *   RouterProvider       -> picks the page from the URL (router.tsx)
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { LiveEventsProvider } from './live/LiveEventsProvider';
import { router } from './router';
import './index.css';

/** The <div id="root"> in index.html that React renders into. */
const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element in index.html');

/** Shared API data cache; data counts as fresh for 10 s before being re-fetched. */
const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 10_000 } } });

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LiveEventsProvider>
        <RouterProvider router={router} />
      </LiveEventsProvider>
    </QueryClientProvider>
  </StrictMode>,
);
