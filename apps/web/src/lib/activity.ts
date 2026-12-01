/** Helpers for the Activity page: grouping tool calls into sessions and showing arguments. */
import type { AgentEvent } from '@preppilot/shared';

/** One Claude Code / Desktop connection, or one Ask-page question, with its calls (newest first). */
export interface Session {
  id: string;
  client: string | null;
  lastAt: string;
  calls: AgentEvent[];
}

/** Groups calls (newest first) into sessions, keeping the newest session first. */
export function groupBySession(events: AgentEvent[]): Session[] {
  const sessions = new Map<string, Session>();
  for (const event of events) {
    const session = sessions.get(event.sessionId) ?? {
      id: event.sessionId,
      client: event.client,
      lastAt: event.createdAt,
      calls: [],
    };
    session.calls.push(event);
    sessions.set(event.sessionId, session);
  }
  return [...sessions.values()];
}

/** { query: "consistent hashing", limit: 5 } -> query: "consistent hashing", limit: 5 */
export function formatArgs(args: Record<string, unknown>): string {
  return Object.entries(args)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join(', ');
}
