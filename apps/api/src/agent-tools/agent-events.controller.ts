/**
 * GET /agent-events: the latest tool calls by Claude, newest first, so the Activity page is
 * not empty when it opens (new calls then arrive live over GET /events).
 *
 * Example: GET /agent-events?limit=50
 */
import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import type { AgentEvent } from '@preppilot/shared';
import { z } from 'zod';
import { AgentEventsRepository } from './agent-events.repository';

/** Query string of GET /agent-events: limit (1-500, default 100). */
const QuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(500).default(100) });

/** Serves GET /agent-events. */
@Controller('agent-events')
export class AgentEventsController {
  constructor(private readonly events: AgentEventsRepository) {}

  /** The latest tool calls, newest first. */
  @Get()
  latest(@Query() query: Record<string, unknown>): Promise<AgentEvent[]> {
    const parsed = QuerySchema.safeParse(query);
    if (!parsed.success) throw new BadRequestException(z.prettifyError(parsed.error));
    return this.events.latest(parsed.data.limit);
  }
}
