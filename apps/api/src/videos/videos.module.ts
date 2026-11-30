/**
 * Groups everything for Phase 1b (YouTube videos): the service, its database layer, the
 * YouTube client and the endpoints. Uses SyncModule's lock and indexer, so a video run and
 * a sync never write at the same time.
 */
import { Module } from '@nestjs/common';
import { SyncModule } from '../sync/sync.module';
import { VideosController } from './videos.controller';
import { VideosRepository } from './videos.repository';
import { VideosService } from './videos.service';
import { HTTP_FETCH, YouTubeClient, type HttpFetch } from './youtube.client';

/** Calls the global fetch at request time (so tests can replace it). */
const globalFetch: HttpFetch = (input, init) => fetch(input, init);

/** The YouTube video feature (see the header). */
@Module({
  imports: [SyncModule],
  controllers: [VideosController],
  providers: [
    VideosService,
    VideosRepository,
    YouTubeClient,
    { provide: HTTP_FETCH, useValue: globalFetch },
  ],
  exports: [VideosService],
})
export class VideosModule {}
