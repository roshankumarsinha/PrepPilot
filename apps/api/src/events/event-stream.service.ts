/**
 * Listens to the `preppilot_events` channel in Postgres and turns every event into an
 * RxJS stream that GET /events sends to browsers.
 *
 * It keeps ONE dedicated connection open (LISTEN needs its own connection, not one borrowed
 * from the pool). If that connection drops, e.g. Postgres restarts, it reconnects every
 * few seconds until Postgres is back.
 *
 * Example: `pnpm sync` in your terminal publishes "sync.repo.finished" -> Postgres -> this
 * service -> every open browser tab gets it within milliseconds.
 */
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AppEventSchema, type AppEvent } from '@preppilot/shared';
import { Client } from 'pg';
import { Subject, type Observable } from 'rxjs';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { EVENTS_CHANNEL } from './event-publisher';

/** Wait before reconnecting after the LISTEN connection drops. */
const RECONNECT_DELAY_MS = 3_000;

/** Holds the LISTEN connection and republishes events as an RxJS stream. */
@Injectable()
export class EventStreamService implements OnModuleInit, OnModuleDestroy {
  /** Logs connection problems and malformed events. */
  private readonly logger = new Logger(EventStreamService.name);
  /** Where received events are pushed; every open /events response subscribes to it. */
  private readonly subject = new Subject<AppEvent>();
  /** The dedicated LISTEN connection, or null while reconnecting. */
  private client: Client | null = null;
  /** Pending reconnect, so only one is ever scheduled at a time. */
  private reconnectTimer: NodeJS.Timeout | null = null;
  /** Set when the app shuts down, so it stops reconnecting. */
  private stopped = false;

  constructor(@Inject(ENV) private readonly env: Env) {}

  /** Every event published from now on, by any process. */
  get events(): Observable<AppEvent> {
    return this.subject.asObservable();
  }

  /** Connects and starts listening when the app starts. */
  async onModuleInit(): Promise<void> {
    await this.connect();
  }

  /** Stops listening, ends the stream and closes the connection when the app stops. */
  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.subject.complete();
    await this.client?.end().catch(() => undefined);
  }

  /** Opens a connection, subscribes with LISTEN, and wires up notification and error handlers. */
  private async connect(): Promise<void> {
    const client = new Client({ connectionString: this.env.DATABASE_URL });
    client.on('notification', (message) => {
      this.handle(message.payload);
    });
    client.on('error', (error) => {
      this.logger.warn(`Event listener lost its connection: ${error.message}`);
      this.scheduleReconnect();
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${EVENTS_CHANNEL}`);
      this.client = client;
    } catch (error) {
      this.logger.warn(`Event listener could not connect: ${(error as Error).message}`);
      await client.end().catch(() => undefined);
      this.scheduleReconnect();
    }
  }

  /** Drops the broken connection and tries again in a few seconds. */
  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    const old = this.client;
    this.client = null;
    void old?.end().catch(() => undefined);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, RECONNECT_DELAY_MS);
  }

  /** Parses one notification and passes it on if it is a known event. */
  private handle(payload: string | undefined): void {
    if (!payload) return;
    try {
      const parsed = AppEventSchema.safeParse(JSON.parse(payload));
      if (parsed.success) this.subject.next(parsed.data);
      else this.logger.warn(`Ignoring an event with an unknown shape: ${payload.slice(0, 120)}`);
    } catch {
      this.logger.warn('Ignoring an event that is not JSON');
    }
  }
}
