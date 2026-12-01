/** Writing and reading the tool-call log (`agent_events`). */
import { Injectable } from '@nestjs/common';
import type { AgentEvent } from '@preppilot/shared';
import { desc } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { agentEvents, type AgentEventRow } from '../database/schema';

/** A tool call to store; id and time are filled in by the database. */
export type NewAgentEvent = Omit<AgentEventRow, 'id' | 'createdAt'>;

/** The SQL for the tool-call log (see the header). */
@Injectable()
export class AgentEventsRepository {
  constructor(private readonly database: DatabaseService) {}

  /** Stores one tool call and returns it as the API shows it. */
  async insert(event: NewAgentEvent): Promise<AgentEvent> {
    const [row] = await this.database.db.insert(agentEvents).values(event).returning();
    if (!row) throw new Error('Could not record the tool call');
    return toAgentEvent(row);
  }

  /** The latest tool calls, newest first (GET /agent-events). */
  async latest(limit: number): Promise<AgentEvent[]> {
    const rows = await this.database.db
      .select()
      .from(agentEvents)
      .orderBy(desc(agentEvents.createdAt), desc(agentEvents.id))
      .limit(limit);
    return rows.map(toAgentEvent);
  }
}

/** A database row in the shape the API returns (dates as ISO strings). */
function toAgentEvent(row: AgentEventRow): AgentEvent {
  return { ...row, createdAt: row.createdAt.toISOString() };
}
