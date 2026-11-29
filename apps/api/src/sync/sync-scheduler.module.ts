/**
 * The 15-minute timer as its own module.
 *
 * Why separate: the API server imports it, but `pnpm sync` does not. A one-off
 * command should not start a timer.
 */
import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { VideosModule } from '../videos/videos.module';
import { SyncModule } from './sync.module';
import { SyncScheduler } from './sync.scheduler';

/** Only the API server imports this; the CLI syncs once and exits. */
@Module({
  imports: [ScheduleModule.forRoot(), SyncModule, VideosModule],
  providers: [SyncScheduler],
})
export class SyncSchedulerModule {}
