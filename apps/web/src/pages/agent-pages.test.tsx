/** TEST: the Activity and Ask pages (Phase 3), with a fake API and fake live events. */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FakeEventSource } from '../test/fake-event-source';
import { agentEvents, healthyResponse, repos, stats, syncRuns } from '../test/fixtures';
import { apiResponses, renderPage } from '../test/render-page';
import { formatArgs, groupBySession } from '../lib/activity';

/** The two fixture calls, checked once so tests need no non-null assertions. */
const [chunkCall, searchCall] = agentEvents;
if (!chunkCall || !searchCall) throw new Error('fixture agentEvents needs two calls');

/** Fake answers for the stats, repos, sync log and health endpoints; each test adds the agent endpoint it needs. */
const baseApi = {
  '/stats': stats,
  '/repos': repos,
  '/sync/runs': syncRuns,
  '/health': healthyResponse,
};

describe('Activity', () => {
  it('shows past tool calls grouped by session', async () => {
    vi.stubGlobal('fetch', apiResponses({ ...baseApi, '/agent-events': agentEvents }).fetchMock);
    renderPage('/activity');

    const session = await screen.findByLabelText('Session session-1');
    expect(within(session).getByText('Claude Code')).toBeInTheDocument();
    expect(within(session).getByText('2 calls', { exact: false })).toBeInTheDocument();
    expect(within(session).getByText('query: "consistent hashing"')).toBeInTheDocument();
    expect(within(session).getByText('92 ms')).toBeInTheDocument();
  });

  it('adds a new tool call the moment it arrives', async () => {
    vi.stubGlobal('fetch', apiResponses({ ...baseApi, '/agent-events': [] }).fetchMock);
    renderPage('/activity');
    expect(await screen.findByText('No tool calls yet.')).toBeInTheDocument();

    act(() => {
      FakeEventSource.emit({
        type: 'agent.tool_called',
        event: { ...searchCall, id: 9, sessionId: 'live' },
      });
    });

    expect(await screen.findByText('query: "consistent hashing"')).toBeInTheDocument();
    expect(screen.queryByText('No tool calls yet.')).toBeNull();
  });
});

describe('Ask', () => {
  it('without an API key, explains how to ask through Claude Code instead', async () => {
    vi.stubGlobal(
      'fetch',
      apiResponses({
        ...baseApi,
        '/ask/status': { available: false, model: null, reason: 'No ANTHROPIC_API_KEY in .env.' },
      }).fetchMock,
    );
    renderPage('/ask');

    expect(
      await screen.findByText('Ask through Claude Code or Claude Desktop'),
    ).toBeInTheDocument();
    expect(screen.getByText('No ANTHROPIC_API_KEY in .env.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Your question' })).toBeNull();
  });

  it('with a key, sends the question and shows the answer with working links', async () => {
    const api = apiResponses({
      ...baseApi,
      '/ask/status': { available: true, model: 'claude-opus-5-5', reason: null },
      '/ask': {
        answer:
          'Consistent hashing puts keys on a ring ([Consistency](https://github.com/me/notes/blob/abc/README.md#L1-L5)).\n\n- **Fewer moves** when a node joins',
        sessionId: 's1',
        model: 'claude-opus-5-5',
        stopReason: 'end_turn',
        toolCalls: 2,
        usage: { inputTokens: 4200, outputTokens: 310 },
      },
    });
    vi.stubGlobal('fetch', api.fetchMock);
    renderPage('/ask');

    await userEvent.type(
      await screen.findByRole('textbox', { name: 'Your question' }),
      'What is consistent hashing?',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));

    const answer = await screen.findByLabelText('Answer');
    expect(within(answer).getByRole('link', { name: 'Consistency' })).toHaveAttribute(
      'href',
      'https://github.com/me/notes/blob/abc/README.md#L1-L5',
    );
    expect(within(answer).getByText('Fewer moves').tagName).toBe('STRONG');
    expect(within(answer).getByText(/2 tool calls/)).toBeInTheDocument();
    expect(api.calls).toContainEqual({ url: '/api/ask', method: 'POST' });
  });

  it('shows the reason when the Claude API fails', async () => {
    vi.stubGlobal(
      'fetch',
      apiResponses({
        ...baseApi,
        '/ask/status': { available: true, model: 'claude-opus-5-5', reason: null },
        '/ask': {
          status: 502,
          body: { message: 'The Claude API rejected ANTHROPIC_API_KEY. Check the key in .env.' },
        },
      }).fetchMock,
    );
    renderPage('/ask');

    await userEvent.type(await screen.findByRole('textbox', { name: 'Your question' }), 'q');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('rejected ANTHROPIC_API_KEY');
    });
  });
});

describe('activity helpers', () => {
  it('groups calls by session, newest session first', () => {
    const later = {
      ...chunkCall,
      id: 3,
      sessionId: 'session-2',
      createdAt: '2026-11-30T11:00:00.000Z',
    };
    expect(groupBySession([later, ...agentEvents]).map((s) => [s.id, s.calls.length])).toEqual([
      ['session-2', 1],
      ['session-1', 2],
    ]);
  });

  it('shows arguments compactly', () => {
    expect(formatArgs({ query: 'bloom', limit: 5 })).toBe('query: "bloom", limit: 5');
  });
});
