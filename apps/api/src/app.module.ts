/**
 * The ROOT MODULE: the list of every feature the HTTP server is built from.
 *
 * Why: NestJS builds the app from modules. Each import below is one feature
 * (config, database, embeddings, health check, sync, 15-minute timer). Remove one
 * and that feature disappears from the server.
 *
 * Example: SyncModule adds `POST /sync`; SyncSchedulerModule adds the timer.
 */
import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { EmbeddingsModule } from './embeddings/embeddings.module';
import { AgentToolsModule } from './agent-tools/agent-tools.module';
import { AskModule } from './ask/ask.module';
import { EvalsModule } from './evals/evals.module';
import { EventsModule, EventsStreamModule } from './events/events.module';
import { HealthModule } from './health/health.module';
import { InterviewModule } from './interview/interview.module';
import { NotesModule } from './notes/notes.module';
import { SearchModule } from './search/search.module';
import { VideosModule } from './videos/videos.module';
import { SyncSchedulerModule } from './sync/sync-scheduler.module';
import { SyncModule } from './sync/sync.module';

/** The HTTP server, assembled from every feature module listed in `imports`. */
@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    EmbeddingsModule,
    EventsModule,
    EventsStreamModule,
    HealthModule,
    SyncModule,
    VideosModule,
    SearchModule,
    NotesModule,
    AgentToolsModule,
    AskModule,
    InterviewModule,
    EvalsModule,
    SyncSchedulerModule,
  ],
})
export class AppModule {}
