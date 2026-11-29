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
import { HealthModule } from './health/health.module';
import { VideosModule } from './videos/videos.module';
import { SyncSchedulerModule } from './sync/sync-scheduler.module';
import { SyncModule } from './sync/sync.module';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    EmbeddingsModule,
    HealthModule,
    SyncModule,
    VideosModule,
    SyncSchedulerModule,
  ],
})
export class AppModule {}
