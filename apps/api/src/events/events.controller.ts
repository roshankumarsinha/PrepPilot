/**
 * GET /events: a Server-Sent Events stream of everything that happens (sync progress,
 * video lookups, and every tool call by Claude).
 *
 * The browser opens it once with `new EventSource('/api/events')` and receives each event
 * as it happens. A "ping" every 25 seconds keeps the connection from being closed as idle.
 *
 * Try it:  curl -N localhost:3000/events   then run `pnpm sync` in another terminal.
 */
import { Controller, Sse, type MessageEvent } from '@nestjs/common';
import { interval, map, merge, type Observable } from 'rxjs';
import { EventStreamService } from './event-stream.service';

/** A keep-alive message this often stops proxies from closing an idle stream. */
const PING_EVERY_MS = 25_000;

/** Serves GET /events. */
@Controller('events')
export class EventsController {
  constructor(private readonly stream: EventStreamService) {}

  /** Every event plus a ping every 25 s, sent as Server-Sent Events. */
  @Sse()
  events(): Observable<MessageEvent> {
    return merge(
      this.stream.events.pipe(map((event): MessageEvent => ({ data: event }))),
      interval(PING_EVERY_MS).pipe(map((): MessageEvent => ({ type: 'ping', data: {} }))),
    );
  }
}
