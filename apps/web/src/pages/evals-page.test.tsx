/** TEST: the Evals page (Phase 5): the result, the runs, the questions, and a run started live. */
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FakeEventSource } from '../test/fake-event-source';
import {
  evalRun,
  evalRunDetail,
  healthyResponse,
  olderEvalRun,
  repos,
  stats,
  syncRuns,
} from '../test/fixtures';
import { apiResponses, renderPage } from '../test/render-page';

/** Fake answers for the endpoints the layout loads around the page. */
const baseApi = {
  '/stats': stats,
  '/repos': repos,
  '/sync/runs': syncRuns,
  '/health': healthyResponse,
};

describe('Evals', () => {
  it('explains how to run the first eval when there are no runs', async () => {
    vi.stubGlobal('fetch', apiResponses({ ...baseApi, '/evals/runs': [] }).fetchMock);
    renderPage('/evals');

    expect(await screen.findByText('No eval runs yet')).toBeInTheDocument();
    expect(screen.getByText('pnpm evals')).toBeInTheDocument();
  });

  it('states the latest result, highlights the best mode and lists the runs', async () => {
    vi.stubGlobal(
      'fetch',
      apiResponses({
        ...baseApi,
        '/evals/runs/2': evalRunDetail,
        '/evals/runs': [evalRun, olderEvalRun],
      }).fetchMock,
    );
    renderPage('/evals');

    expect(
      await screen.findByText(
        'Hybrid search finds the right note in the top 5 for 100.0% of questions: +50.0 points over vector-only, +50.0 points over keyword-only.',
      ),
    ).toBeInTheDocument();
    const hybrid = screen.getByLabelText('Hybrid score');
    expect(within(hybrid).getByText('Best')).toBeInTheDocument();
    expect(within(hybrid).getByText('hit@5 · 2/2 found · MRR 0.750')).toBeInTheDocument();
    expect(within(screen.getByLabelText('Vector-only score')).queryByText('Best')).toBeNull();

    const runs = screen.getByRole('list', { name: 'Eval runs' });
    expect(within(runs).getByText('#2')).toBeInTheDocument();
    expect(within(runs).getByText('#1')).toBeInTheDocument();
    // Run 2 asked different questions from run 1, so the page warns about comparing them.
    expect(within(runs).getByText('questions changed')).toBeInTheDocument();
  });

  it('shows each question’s rank per mode, and what came back when opened', async () => {
    vi.stubGlobal(
      'fetch',
      apiResponses({
        ...baseApi,
        '/evals/runs/2': evalRunDetail,
        '/evals/runs': [evalRun],
      }).fetchMock,
    );
    renderPage('/evals/2');

    const table = await screen.findByRole('table', { name: 'Questions' });
    const question = within(table).getByRole('button', {
      name: 'Can a bloom filter say an item is missing when it was added?',
    });
    const row = question.closest('tr');
    if (!row) throw new Error('question row not found');
    // Hybrid found it first, vector at 7 (outside the top 5), keyword not at all.
    expect(
      within(row)
        .getAllByText(/^(1|7|—)$/)
        .map((cell) => cell.textContent),
    ).toEqual(['1', '7', '—']);

    await userEvent.click(question);
    // "Expected:" is its own span; the target follows it in the same line.
    expect(
      screen.getByText('Some-Important-Concepts/README.md › Key Properties'),
    ).toHaveTextContent('Expected: Some-Important-Concepts/README.md › Key Properties');
    expect(screen.getByLabelText('correct')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open on GitHub' })).toHaveAttribute(
      'href',
      expect.stringContaining('README.md#L18-L25'),
    );
    expect(screen.getByText('No results')).toBeInTheDocument();
  });

  it('starts a run and moves its progress bar as live events arrive', async () => {
    const running = { ...evalRun, id: 3, status: 'running' as const, done: 0, scores: [] };
    const { fetchMock, calls } = apiResponses({
      ...baseApi,
      '/evals/run': { started: true, runId: 3 },
      '/evals/runs/2': evalRunDetail,
      '/evals/runs': [running, evalRun],
    });
    vi.stubGlobal('fetch', fetchMock);
    renderPage('/evals');

    const progress = await screen.findByLabelText('Eval run in progress');
    expect(within(progress).getByText(/Run #3: 0 of 6 searches/)).toBeInTheDocument();
    // A run is in progress, so the button waits for it.
    expect(screen.getByRole('button', { name: 'Running…' })).toBeDisabled();

    act(() => {
      FakeEventSource.emit({ type: 'evals.progress', runId: 3, done: 4, total: 6 });
    });
    expect(await within(progress).findByText(/Run #3: 4 of 6 searches/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('posts a new run and shows why it was refused', async () => {
    const { fetchMock, calls } = apiResponses({
      ...baseApi,
      '/evals/run': {
        status: 400,
        body: { message: 'These expected answers in evals.yaml match no indexed note' },
      },
      '/evals/runs/2': evalRunDetail,
      '/evals/runs': [evalRun],
    });
    vi.stubGlobal('fetch', fetchMock);
    renderPage('/evals');

    await userEvent.click(await screen.findByRole('button', { name: 'Run evals' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'These expected answers in evals.yaml match no indexed note',
    );
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.url)).toEqual(['/api/evals/run']);
  });
});
