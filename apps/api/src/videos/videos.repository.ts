/**
 * Every database read and write for YouTube videos (Phase 1b), in one place.
 *
 * The key idea: `links` holds every URL found in a note chunk (a video linked from three
 * notes has three rows); `videos` holds each YouTube URL ONCE, with its title.
 */
import { Injectable } from '@nestjs/common';
import type { VideoStatus, VideoSummary } from '@preppilot/shared';
import { eq, or, sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { documents, videos, type VideoRow } from '../database/schema';
import type { StoredDocument } from '../sync/index.repository';

/** A failed lookup is retried on later runs, up to this many attempts in total. */
export const MAX_ATTEMPTS = 3;

/** Video SQL (see the header). */
@Injectable()
export class VideosRepository {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.db;
  }

  /**
   * Brings `videos` in line with the notes: adds YouTube URLs that are new in a note, and
   * deletes videos no note links to any more (their chunk goes too).
   */
  async reconcile(): Promise<{ added: number; removed: number }> {
    const added = await this.db.execute(sql`
      insert into videos (url)
      select distinct l.url from links l
      join chunks c on c.id = l.chunk_id
      join documents d on d.id = c.document_id
      where l.kind = 'youtube' and d.repo_id is not null
      on conflict (url) do nothing`);
    const removed = await this.db.execute(sql`
      delete from videos v
      where not exists (
        select 1 from links l
        join chunks c on c.id = l.chunk_id
        join documents d on d.id = c.document_id
        where l.url = v.url and d.repo_id is not null
      )`);
    return { added: added.rowCount ?? 0, removed: removed.rowCount ?? 0 };
  }

  /** Videos to look up now: new ones, and failed ones with attempts left. */
  async due(limit?: number): Promise<VideoRow[]> {
    const query = this.db
      .select()
      .from(videos)
      .where(
        or(
          eq(videos.status, 'pending'),
          sql`(${videos.status} = 'failed' and ${videos.attempts} < ${MAX_ATTEMPTS})`,
        ),
      )
      .orderBy(videos.id);
    return limit === undefined ? query : query.limit(limit);
  }

  /** The video's stored document (its single chunk), if it was fetched before. */
  async documentFor(videoId: number): Promise<StoredDocument | undefined> {
    const [row] = await this.db
      .select({ id: documents.id, contentHash: documents.contentHash })
      .from(documents)
      .where(eq(documents.videoId, videoId));
    return row;
  }

  /** Records the title and channel YouTube returned. */
  async markFetched(id: number, title: string, channel: string | null): Promise<void> {
    await this.db
      .update(videos)
      .set({ status: 'fetched', title, channel, detail: null, fetchedAt: new Date() })
      .where(eq(videos.id, id));
  }

  /** Records why a lookup failed and counts the attempt. */
  async markNotFetched(id: number, status: 'gone' | 'failed', detail: string): Promise<void> {
    await this.db
      .update(videos)
      .set({ status, detail, attempts: sql`${videos.attempts} + 1` })
      .where(eq(videos.id, id));
  }

  /** How many videos are in each status, e.g. fetched: 130 (printed by `pnpm videos`). */
  async countByStatus(): Promise<{ status: VideoStatus; count: number }[]> {
    return this.db
      .select({ status: videos.status, count: sql<number>`count(*)::int` })
      .from(videos)
      .groupBy(videos.status)
      .orderBy(videos.status);
  }

  /** Videos with the notes that link them, for GET /videos (e.g. ?status=gone). */
  async list(filter: { status?: VideoStatus; limit: number }): Promise<VideoSummary[]> {
    const where = filter.status ? sql`where v.status = ${filter.status}` : sql``;
    const result = await this.db.execute<{
      url: string;
      status: VideoStatus;
      title: string | null;
      channel: string | null;
      detail: string | null;
      fetched_at: Date | string | null;
      linked_from: { repo: string; path: string }[] | null;
    }>(sql`
      select v.url, v.status, v.title, v.channel, v.detail, v.fetched_at,
        (select json_agg(distinct jsonb_build_object('repo', r.name, 'path', d.path))
          from links l join chunks c on c.id = l.chunk_id
          join documents d on d.id = c.document_id join repos r on r.id = d.repo_id
          where l.url = v.url) as linked_from
      from videos v
      ${where}
      order by v.status, v.title nulls last, v.url
      limit ${filter.limit}`);

    return result.rows.map((row) => ({
      url: row.url,
      status: row.status,
      title: row.title,
      channel: row.channel,
      detail: row.detail,
      fetchedAt: row.fetched_at === null ? null : new Date(row.fetched_at).toISOString(),
      linkedFrom: row.linked_from ?? [],
    }));
  }
}
