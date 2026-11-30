/**
 * TEST HELPER: renders the real app (layout + router) at a URL, with a fresh data cache and
 * the live-events provider, exactly like main.tsx does.
 *
 * Example: renderPage('/search?q=bloom')
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { LiveEventsProvider } from '../live/LiveEventsProvider';
import { routes } from '../router';

/** Renders the app at `url` and returns the testing-library view plus the router. */
export function renderPage(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [url] });
  const view = render(
    <QueryClientProvider client={client}>
      <LiveEventsProvider>
        <RouterProvider router={router} />
      </LiveEventsProvider>
    </QueryClientProvider>,
  );
  return { ...view, router };
}

/**
 * A fake `fetch` answering API paths from a table. Each value is the JSON body (200), or
 * { status, body } for errors. Records every requested URL in `calls`.
 */
export function apiResponses(routes: Record<string, unknown>) {
  const calls: { url: string; method: string }[] = [];
  const fetchMock = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, method: init?.method ?? 'GET' });
    const key = Object.keys(routes)
      .sort((a, b) => b.length - a.length)
      .find((path) => url.startsWith(`/api${path}`));
    const answer: unknown =
      key === undefined ? { status: 404, body: { message: 'not found' } } : routes[key];
    const { status, body } = isErrorAnswer(answer) ? answer : { status: 200, body: answer };
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  };
  return { fetchMock, calls };
}

/** `{ status: 409, body: {...} }` in the routes table means "answer with this error". */
function isErrorAnswer(answer: unknown): answer is { status: number; body: unknown } {
  return (
    typeof answer === 'object' &&
    answer !== null &&
    'status' in answer &&
    typeof answer.status === 'number' &&
    'body' in answer
  );
}
