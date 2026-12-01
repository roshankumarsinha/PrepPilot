/** TEST: the Interview and Progress pages and the Dashboard's weakest topics (Phase 4). */
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FakeEventSource } from '../test/fake-event-source';
import {
  emptyProgress,
  healthyResponse,
  interviewDetail,
  interviewSummary,
  progress,
  repos,
  rounds,
  stats,
  syncRuns,
} from '../test/fixtures';
import { apiResponses, renderPage } from '../test/render-page';

/** Fake answers for the endpoints every page around these tests loads. */
const baseApi = {
  '/stats': stats,
  '/repos': repos,
  '/sync/runs': syncRuns,
  '/health': healthyResponse,
  '/interviews/rounds': rounds,
  '/progress': progress,
};

describe('Interview', () => {
  it('explains how to start an interview from Claude Code when there is none', async () => {
    vi.stubGlobal('fetch', apiResponses({ ...baseApi, '/interviews': [] }).fetchMock);
    renderPage('/interview');

    expect(await screen.findByText('Start a mock interview from Claude Code')).toBeInTheDocument();
    expect(screen.getByText('/mcp__preppilot__mock-interview lld')).toBeInTheDocument();
    expect(await screen.findByText('Low-level design')).toBeInTheDocument();
    expect(screen.getByText('320 topics')).toBeInTheDocument();
  });

  it('shows the newest interview: transcript, scores, out-of-date notes, sources and timeline', async () => {
    vi.stubGlobal(
      'fetch',
      apiResponses({
        ...baseApi,
        '/interviews': [interviewSummary],
        '/interviews/7': interviewDetail,
      }).fetchMock,
    );
    renderPage('/interview');

    const first = await screen.findByRole('listitem', { name: 'Question 1' });
    expect(
      within(first).getByText('When would you choose a singleton, and what does it cost you?'),
    ).toBeInTheDocument();
    expect(
      within(first).getByText('When I need one shared instance, like a logger.'),
    ).toBeInTheDocument();
    expect(within(first).getByText('4/10')).toBeInTheDocument();
    expect(within(first).getByText('Missing')).toBeInTheDocument();
    expect(within(first).getByText('Out of date')).toBeInTheDocument();

    const second = screen.getByRole('listitem', { name: 'Question 2' });
    expect(within(second).getByText('Waiting for your answer…')).toBeInTheDocument();

    // The sources panel follows the latest question, then the one you click.
    const sources = screen.getByLabelText('Sources');
    expect(within(sources).getByText('Design Patterns › Observer')).toBeInTheDocument();
    await userEvent.click(within(first).getByRole('button'));
    expect(within(sources).getByText('Design Patterns › Singleton')).toBeInTheDocument();
    expect(within(sources).getByText('changed since')).toBeInTheDocument();
    expect(within(sources).getByRole('link', { name: 'Open on GitHub' })).toHaveAttribute(
      'href',
      expect.stringContaining('Readme.md#L40-L52'),
    );

    const timeline = screen.getByRole('list', { name: 'Agent activity' });
    expect(within(timeline).getByText('start_session')).toBeInTheDocument();
    expect(within(timeline).getByText('roundType: "lld"')).toBeInTheDocument();
    expect(screen.getAllByText('Live').length).toBeGreaterThan(0);
  });

  it('shows the question as soon as Claude asks it, then the score', async () => {
    const waiting = {
      ...interviewDetail,
      questions: [{ ...interviewDetail.questions[1], text: null, ordinal: 1 }],
    };
    const routes: Record<string, unknown> = {
      ...baseApi,
      '/interviews': [interviewSummary],
      '/interviews/7': waiting,
    };
    vi.stubGlobal('fetch', apiResponses(routes).fetchMock);
    renderPage('/interview/7');
    expect(await screen.findByText('Claude is writing the question…')).toBeInTheDocument();

    // Claude calls ask_question: the API announces it and the page refetches the interview.
    routes['/interviews/7'] = interviewDetail;
    act(() => {
      FakeEventSource.emit({ type: 'interview.updated', interviewId: 7, change: 'asked' });
    });
    expect(
      await screen.findByText(
        'How does the observer pattern decouple a subject from its listeners?',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Claude is writing the question…')).toBeNull();
  });
});

describe('Progress', () => {
  it('shows totals, the heatmap, and what is due and weakest', async () => {
    vi.stubGlobal('fetch', apiResponses(baseApi).fetchMock);
    renderPage('/progress');

    const totals = await screen.findByRole('region', { name: 'Totals' });
    expect(within(totals).getByText('6.2/10')).toBeInTheDocument();

    const patterns = screen.getByRole('list', { name: 'namaste-frontend-system-design sections' });
    expect(within(patterns).getByText('Design Patterns')).toBeInTheDocument();
    expect(within(patterns).getByText('4/10 · 2 answers')).toBeInTheDocument();

    // The overdue Singleton topic comes first in "Due for review".
    expect(screen.getAllByText('Design Patterns > Singleton')).toHaveLength(2);
    expect(screen.getByText('namaste-frontend-system-design · due now')).toBeInTheDocument();
    expect(screen.getByLabelText('Score trend chart')).toBeInTheDocument();
  });

  it('points to the Interview page before the first answer', async () => {
    vi.stubGlobal('fetch', apiResponses({ ...baseApi, '/progress': emptyProgress }).fetchMock);
    renderPage('/progress');
    const message = await screen.findByText(/No answers yet/);
    expect(within(message).getByRole('link', { name: 'Interview' })).toHaveAttribute(
      'href',
      '/interview',
    );
  });
});

describe('Dashboard', () => {
  it('lists the weakest interview topics', async () => {
    vi.stubGlobal('fetch', apiResponses(baseApi).fetchMock);
    renderPage('/');
    expect(await screen.findByText('Design Patterns > Singleton')).toBeInTheDocument();
    expect(screen.getByText('namaste-frontend-system-design · 2 answers')).toBeInTheDocument();
  });
});
