/**
 * TEST: the three pages, rendered through the real router with a fake API and fake live
 * events.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FakeEventSource } from '../test/fake-event-source';
import { healthyResponse, repos, searchResponse, stats, syncRuns } from '../test/fixtures';
import { apiResponses, renderPage } from '../test/render-page';

/** Fake answers for the stats, repos, sync log and health endpoints; tests add search or error answers on top. */
const baseApi = {
  '/stats': stats,
  '/repos': repos,
  '/sync/runs': syncRuns,
  '/health': healthyResponse,
};

describe('Dashboard', () => {
  it('shows the index numbers, chunks per repo and recent syncs', async () => {
    vi.stubGlobal('fetch', apiResponses(baseApi).fetchMock);
    renderPage('/');

    expect(await screen.findByText('1,933')).toBeInTheDocument();
    expect(screen.getByText('from 367 files')).toBeInTheDocument();
    expect(screen.getByText('130')).toBeInTheDocument();
    expect(await screen.findByText('704')).toBeInTheDocument();
    expect(screen.getByText(/1 files · 1 embedded/)).toBeInTheDocument();
  });
});

describe('Repos & Sync', () => {
  it('lists repos with their indexed commit linked to GitHub', async () => {
    vi.stubGlobal('fetch', apiResponses(baseApi).fetchMock);
    renderPage('/repos');

    const commit = await screen.findByRole('link', { name: 'ff6ec8b' });
    expect(commit).toHaveAttribute('href', 'https://github.com/roshan/DSA/commit/ff6ec8b5421fc37c');
  });

  it('starts a sync and shows its live progress', async () => {
    const api = apiResponses({
      ...baseApi,
      '/sync': { started: true, repos: ['DSA', 'Some-Important-Concepts'] },
    });
    vi.stubGlobal('fetch', api.fetchMock);
    renderPage('/repos');

    await userEvent.click(await screen.findByRole('button', { name: 'Sync all' }));
    expect(api.calls).toContainEqual({ url: '/api/sync', method: 'POST' });

    act(() => {
      FakeEventSource.emit({
        type: 'sync.started',
        trigger: 'manual',
        repos: ['DSA', 'Some-Important-Concepts'],
      });
      FakeEventSource.emit({
        type: 'sync.repo.progress',
        repo: 'DSA',
        mode: 'full',
        done: 120,
        total: 319,
      });
    });
    expect(await screen.findByText('120 / 319 files')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Syncing/ })).toBeDisabled();

    act(() => {
      FakeEventSource.emit({
        type: 'sync.repo.finished',
        repo: 'DSA',
        status: 'success',
        mode: 'incremental',
        filesChanged: 1,
        chunksAdded: 1,
        chunksRemoved: 1,
        chunksEmbedded: 1,
        durationMs: 900,
        error: null,
      });
      FakeEventSource.emit({ type: 'sync.finished', repos: 2, failed: 0 });
    });
    expect(await screen.findByText('1 file changed · 1 embedded')).toBeInTheDocument();
    expect(screen.getByText(/^Finished/)).toBeInTheDocument();
    // The finished sync refreshes the repo table and the log.
    await waitFor(() => {
      expect(api.calls.filter((c) => c.url === '/api/repos').length).toBeGreaterThan(1);
    });
  });

  it('explains when a sync is already running', async () => {
    vi.stubGlobal(
      'fetch',
      apiResponses({
        ...baseApi,
        '/sync': { status: 409, body: { message: 'A sync is already running' } },
      }).fetchMock,
    );
    renderPage('/repos');

    await userEvent.click(await screen.findByRole('button', { name: 'Sync DSA' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A sync is already running');
  });
});

describe('Search', () => {
  it('shows results with highlights, GitHub links, twins and videos', async () => {
    const api = apiResponses({ ...baseApi, '/search': searchResponse });
    vi.stubGlobal('fetch', api.fetchMock);
    renderPage('/search?q=bloom+filter');

    const results = await screen.findByRole('region', { name: 'Results' });
    expect(within(results).getByText('Key Properties')).toBeInTheDocument();
    expect(within(results).getByText('bloom').tagName).toBe('MARK');
    expect(within(results).getAllByRole('link', { name: /Open on GitHub/ })[0]).toHaveAttribute(
      'href',
      'https://github.com/roshan/Some-Important-Concepts/blob/09e9825/README.md#L18-L25',
    );
    expect(
      within(results).getByRole('link', { name: 'also in Merge 2 BST (JavaScript)' }),
    ).toBeInTheDocument();
    expect(within(results).getByRole('link', { name: /Watch on YouTube/ })).toBeInTheDocument();
    expect(
      api.calls.some((c) => c.url.startsWith('/api/search?q=bloom+filter&mode=hybrid&kind=all')),
    ).toBe(true);
  });

  it('searches again in keyword mode when the toggle changes', async () => {
    const api = apiResponses({ ...baseApi, '/search': searchResponse });
    vi.stubGlobal('fetch', api.fetchMock);
    renderPage('/search?q=bloom');

    await screen.findByRole('region', { name: 'Results' });
    await userEvent.click(screen.getByRole('radio', { name: 'Keyword' }));
    await waitFor(() => {
      expect(api.calls.some((c) => c.url.includes('mode=keyword'))).toBe(true);
    });
  });

  it('submits a typed question', async () => {
    const api = apiResponses({ ...baseApi, '/search': searchResponse });
    vi.stubGlobal('fetch', api.fetchMock);
    renderPage('/search');

    expect(screen.getByText(/Type a question above/)).toBeInTheDocument();
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Search your notes' }),
      'event loop{Enter}',
    );
    await waitFor(() => {
      expect(api.calls.some((c) => c.url.includes('q=event+loop'))).toBe(true);
    });
  });

  it('shows the reason when search fails (e.g. Ollama is down)', async () => {
    vi.stubGlobal(
      'fetch',
      apiResponses({
        ...baseApi,
        '/search': { status: 503, body: { message: 'Vector search needs Ollama' } },
      }).fetchMock,
    );
    renderPage('/search?q=bloom');
    expect(await screen.findByRole('alert')).toHaveTextContent('Vector search needs Ollama');
  });
});
