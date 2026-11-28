/**
 * ENTRY POINT of the web app: puts <App /> on the page.
 *
 * Why QueryClientProvider: TanStack Query fetches API data, caches it and refreshes
 * it (e.g. /health every 10 seconds). Every component below can use it.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element in index.html');

const queryClient = new QueryClient();

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
