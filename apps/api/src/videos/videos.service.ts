/**
 * PHASE 1b: makes the YouTube videos linked from your notes searchable by their title.
 *
 * One run (pnpm videos, POST /videos/fetch, or after each scheduled sync):
 *   1. reconcile: add YouTube URLs that are new in your notes, drop ones no note uses
 *   2. for each video that is due (new, or failed with attempts left): ask YouTube's
 *      oEmbed API for its title and channel
 *   3. store "YouTube video <title> by <channel>" as one chunk (embedded once)
 *
 * Example: your Node.js notes link "Node.js Tutorials - 44 - Timer Queue"; afterwards,
 * asking about the timer queue also finds that video.
 * A second run does nothing: every video already has a final status.
 */
import { Injectable, Logger } from '@nestjs/common';
import type { VideoStatus } from '@preppilot/shared';
import { processVideo } from '../ingestion/parse-document';
import { DocumentIndexer } from '../sync/document-indexer';
import { EventPublisher } from '../events/event-publisher';
import { SyncLock } from '../sync/sync-lock';
import { SyncBusyError } from '../sync/sync.types';
import { VideosRepository } from './videos.repository';
import { YouTubeClient } from './youtube.client';

/** What one run did; logged and announced as a live event. */
export interface VideosRunSummary {
  /** Videos looked up in this run. */
  checked: number;
  /** What happened to them, e.g. { fetched: 130, gone: 2 }. */
  results: Partial<Record<VideoStatus, number>>;
  chunksEmbedded: number;
  durationMs: number;
}

/** Looks up video titles (see the header). */
@Injectable()
export class VideosService {
  /** Logs one summary line per run. */
  private readonly logger = new Logger(VideosService.name);

  constructor(
    private readonly videos: VideosRepository,
    private readonly youtube: YouTubeClient,
    private readonly indexer: DocumentIndexer,
    private readonly lock: SyncLock,
    private readonly events: EventPublisher,
  ) {}

  /** Looks up due videos and waits for the result. `limit` caps how many are looked up. */
  async fetchNow(limit?: number): Promise<VideosRunSummary> {
    const held = await this.lock.tryAcquire();
    if (!held) throw new SyncBusyError();
    try {
      return await this.fetchDue(limit);
    } finally {
      await held.release();
    }
  }

  /** Starts a run in the background; throws SyncBusyError if a sync or run is in progress. */
  async start(): Promise<void> {
    const held = await this.lock.tryAcquire();
    if (!held) throw new SyncBusyError();
    this.fetchDue()
      .catch((error: unknown) => {
        this.logger.error(`Background video lookup failed: ${(error as Error).message}`);
      })
      .finally(() => void held.release());
  }

  /** The run itself: reconcile, look up each due video, store its chunk, record the status. */
  private async fetchDue(limit?: number): Promise<VideosRunSummary> {
    const startedAt = Date.now();
    const { added, removed } = await this.videos.reconcile();
    if (added + removed > 0) this.logger.log(`Videos: ${added} new, ${removed} no longer linked`);

    const summary: VideosRunSummary = { checked: 0, results: {}, chunksEmbedded: 0, durationMs: 0 };
    for (const video of await this.videos.due(limit)) {
      const result = await this.youtube.lookup(video.url);
      summary.checked += 1;
      summary.results[result.status] = (summary.results[result.status] ?? 0) + 1;

      if (result.status !== 'fetched') {
        await this.videos.markNotFetched(video.id, result.status, result.detail);
        continue;
      }
      const changes = await this.indexer.save({
        owner: { videoId: video.id },
        path: video.url,
        processed: processVideo(result.title, result.channel),
        stored: await this.videos.documentFor(video.id),
      });
      summary.chunksEmbedded += changes?.chunksEmbedded ?? 0;
      await this.videos.markFetched(video.id, result.title, result.channel);
    }

    summary.durationMs = Date.now() - startedAt;
    if (summary.checked > 0) {
      await this.events.publish({
        type: 'videos.finished',
        checked: summary.checked,
        fetched: summary.results.fetched ?? 0,
        chunksEmbedded: summary.chunksEmbedded,
      });
      const results = Object.entries(summary.results)
        .map(([status, count]) => `${count} ${status}`)
        .join(', ');
      this.logger.log(
        `Videos: ${summary.checked} checked (${results}) · ${summary.chunksEmbedded} embedded · ${summary.durationMs} ms`,
      );
    }
    return summary;
  }
}
