/**
 * Announces something that just happened (e.g. "repo DSA finished syncing") to anyone
 * listening, using Postgres NOTIFY on the `preppilot_events` channel.
 *
 * Why Postgres and not memory: `pnpm sync`, the API server and (Phase 3) the MCP server are
 * separate processes. They share nothing but the database, so the database carries the
 * events. The API server LISTENs and forwards them to the browser (event-stream.service.ts).
 *
 * Example: publish({ type: 'sync.finished', repos: 8, failed: 0 })
 *   -> NOTIFY preppilot_events, '{"type":"sync.finished","repos":8,"failed":0,"at":"..."}'
 *
 * Publishing never fails the caller: a sync must not stop because nobody could be told.
 */
import { Injectable, Logger } from '@nestjs/common';
import type { AppEventInput } from '@preppilot/shared';
import { DatabaseService } from '../database/database.service';

/** The Postgres NOTIFY channel every PrepPilot event travels on. */
export const EVENTS_CHANNEL = 'preppilot_events';

/** Sends one event to every listener through Postgres (see the header). */
@Injectable()
export class EventPublisher {
  /** Logs events that could not be published. */
  private readonly logger = new Logger(EventPublisher.name);

  constructor(private readonly database: DatabaseService) {}

  /** Stamps the event with the current time and sends it. Never throws. */
  async publish(event: AppEventInput): Promise<void> {
    try {
      const payload = JSON.stringify({ ...event, at: new Date().toISOString() });
      await this.database.pool.query('select pg_notify($1, $2)', [EVENTS_CHANNEL, payload]);
    } catch (error) {
      this.logger.warn(`Could not publish ${event.type}: ${(error as Error).message}`);
    }
  }
}
