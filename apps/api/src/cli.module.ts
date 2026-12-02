/**
 * The module used by the command-line tools: `pnpm sync` (sync.main.ts),
 * `pnpm videos` (videos.main.ts) and `pnpm evals` (evals.main.ts).
 *
 * Why a separate module: a CLI must NOT start the HTTP server or the 15-minute timer.
 * It only needs config + database + embeddings + sync + videos + evals, runs once, and exits.
 */
import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { EmbeddingsModule } from './embeddings/embeddings.module';
import { EvalsModule } from './evals/evals.module';
import { EventsModule } from './events/events.module';
import { SyncModule } from './sync/sync.module';
import { VideosModule } from './videos/videos.module';

/** The command-line app: the same features as the server minus HTTP, the event stream and the timer. */
@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    EmbeddingsModule,
    EventsModule,
    SyncModule,
    VideosModule,
    EvalsModule,
  ],
})
export class CliModule {}
