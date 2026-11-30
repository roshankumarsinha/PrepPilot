/**
 * Runs a sync automatically on a timer (every 15 minutes by default).
 *
 * Why: you push notes to GitHub; within 15 minutes PrepPilot picks them up, without
 * you running anything.
 *
 * Settings in .env:
 *   SYNC_CRON=(see .env.example)  cron syntax; the default means "every 15 minutes"
 *   SYNC_SCHEDULE_ENABLED=false  (turns the timer off)
 * After each sync it also looks up the titles of up to 50 new YouTube links (Phase 1b).
If a sync is already running when the timer fires, this round is skipped.
 */
import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { VideosService } from '../videos/videos.service';
import { SyncService } from './sync.service';
import { SyncBusyError } from './sync.types';

/** Name of the timer in Nest's scheduler registry. */
const JOB_NAME = 'sync-repos';
/** At most this many videos are looked up per timer tick, so one tick never takes too long. */
const VIDEOS_PER_TICK = 50;

/** Runs the sync on the `SYNC_CRON` schedule (every 15 minutes by default). */
@Injectable()
export class SyncScheduler implements OnApplicationBootstrap {
  /** Logs the schedule and skipped or failed ticks. */
  private readonly logger = new Logger(SyncScheduler.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly sync: SyncService,
    private readonly videos: VideosService,
    private readonly registry: SchedulerRegistry,
  ) {}

  /** Registers and starts the timer once the app has started (unless turned off in .env). */
  onApplicationBootstrap(): void {
    if (!this.env.SYNC_SCHEDULE_ENABLED) {
      this.logger.log('Scheduled sync is disabled (SYNC_SCHEDULE_ENABLED=false)');
      return;
    }
    const job = CronJob.from({ cronTime: this.env.SYNC_CRON, onTick: () => this.tick() });
    this.registry.addCronJob(JOB_NAME, job);
    job.start();
    this.logger.log(`Scheduled sync: "${this.env.SYNC_CRON}"`);
  }

  /** One timer firing: sync every repo, then look up new videos. Never throws. */
  async tick(): Promise<void> {
    try {
      await this.sync.runNow({ trigger: 'schedule' });
      // New YouTube links found by the sync get their titles right away, a few at a time.
      await this.videos.fetchNow(VIDEOS_PER_TICK);
    } catch (error) {
      if (error instanceof SyncBusyError) {
        this.logger.log('Skipping scheduled sync: another sync is running');
        return;
      }
      this.logger.error(`Scheduled sync failed: ${(error as Error).message}`);
    }
  }
}
