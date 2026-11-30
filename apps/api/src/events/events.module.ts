/**
 * Live events.
 *
 * EventsModule (global): EventPublisher, used by the sync and the video lookup to announce
 *   what they do. Every process has it, including `pnpm sync`.
 * EventsStreamModule: the listener and GET /events. Only the API server imports it; the
 *   CLI never streams to a browser.
 */
import { Global, Module } from '@nestjs/common';
import { EventPublisher } from './event-publisher';
import { EventStreamService } from './event-stream.service';
import { EventsController } from './events.controller';

@Global()
@Module({
  providers: [EventPublisher],
  exports: [EventPublisher],
})
export class EventsModule {}

@Module({
  controllers: [EventsController],
  providers: [EventStreamService],
})
export class EventsStreamModule {}
