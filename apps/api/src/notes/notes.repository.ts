/**
 * The SQL behind reading notes directly (not searching them): one chunk with its neighbours,
 * an outline of what the notes cover, and what changed since a date.
 */
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';

/** One chunk with everything needed to show it and link to it. */
export interface ChunkRecord {
  id: number;
  documentId: number;
  ordinal: number;
  headingPath: string[];
  content: string;
  startLine: number;
  endLine: number;
  path: string;
  repo: string | null;
  repoUrl: string | null;
  commit: string | null;
  videoUrl: string | null;
  videoTitle: string | null;
  videoChannel: string | null;
}

/** Chunk count per (repo, first heading, second heading), the raw material of list_topics. */
export interface OutlineRow {
  repo: string;
  description: string | null;
  topics: string[];
  section: string;
  subsection: string | null;
  chunks: number;
}

/** A note file changed since a date. */
export interface ChangedDocumentRow {
  repo: string;
  repoUrl: string;
  commit: string | null;
  path: string;
  title: string;
  updatedAt: Date;
}

/** The SQL for reading notes directly (see the header). */
@Injectable()
export class NotesRepository {
  constructor(private readonly database: DatabaseService) {}

  /** One chunk by id, or undefined. */
  async chunk(id: number): Promise<ChunkRecord | undefined> {
    const result = await this.database.db.execute(sql`
      select c.id, c.document_id, c.ordinal, c.heading_path, c.content, c.start_line, c.end_line,
        d.path, r.name as repo, r.url as repo_url, r.last_indexed_sha as commit,
        v.url as video_url, v.title as video_title, v.channel as video_channel
      from chunks c
      join documents d on d.id = c.document_id
      left join repos r on r.id = d.repo_id
      left join videos v on v.id = d.video_id
      where c.id = ${id}`);
    const row = result.rows[0];
    if (!row) return undefined;
    return {
      id: row.id as number,
      documentId: row.document_id as number,
      ordinal: row.ordinal as number,
      headingPath: row.heading_path as string[],
      content: row.content as string,
      startLine: row.start_line as number,
      endLine: row.end_line as number,
      path: row.path as string,
      repo: row.repo as string | null,
      repoUrl: row.repo_url as string | null,
      commit: row.commit as string | null,
      videoUrl: row.video_url as string | null,
      videoTitle: row.video_title as string | null,
      videoChannel: row.video_channel as string | null,
    };
  }

  /** Ids of the chunks just before and after `ordinal` in the same document. */
  async neighbours(
    documentId: number,
    ordinal: number,
  ): Promise<{ previous: number | null; next: number | null }> {
    const result = await this.database.db.execute<{
      previous: number | null;
      next: number | null;
    }>(sql`
      select
        (select id from chunks where document_id = ${documentId} and ordinal < ${ordinal}
          order by ordinal desc limit 1) as previous,
        (select id from chunks where document_id = ${documentId} and ordinal > ${ordinal}
          order by ordinal asc limit 1) as next`);
    const row = result.rows[0];
    return { previous: row?.previous ?? null, next: row?.next ?? null };
  }

  /**
   * Chunk counts grouped by repo, first heading and second heading. For a README the first
   * heading is the note's title; for a solution file it is the topic folder (e.g. "Graph").
   */
  async outline(repo?: string): Promise<OutlineRow[]> {
    const result = await this.database.db.execute<{
      repo: string;
      description: string | null;
      topics: string[];
      section: string;
      subsection: string | null;
      chunks: number;
    }>(sql`
      select r.name as repo, r.description, r.topics,
        c.heading_path[1] as section, c.heading_path[2] as subsection, count(*)::int as chunks
      from chunks c
      join documents d on d.id = c.document_id
      join repos r on r.id = d.repo_id
      ${repo ? sql`where lower(r.name) = lower(${repo})` : sql``}
      group by r.name, r.description, r.topics, c.heading_path[1], c.heading_path[2]
      order by r.name, count(*) desc`);
    return result.rows;
  }

  /** How many YouTube videos are indexed. */
  async videoCount(): Promise<number> {
    const result = await this.database.db.execute<{ count: number }>(
      sql`select count(*)::int as count from documents where video_id is not null`,
    );
    return result.rows[0]?.count ?? 0;
  }

  /** Note files added or changed since `since`, newest first (at most `limit`). */
  async changedDocuments(since: Date, limit: number): Promise<ChangedDocumentRow[]> {
    const result = await this.database.db.execute<{
      repo: string;
      repo_url: string;
      commit: string | null;
      path: string;
      title: string;
      updated_at: Date | string;
    }>(sql`
      select r.name as repo, r.url as repo_url, r.last_indexed_sha as commit,
        d.path, d.title, d.changed_at as updated_at
      from documents d
      join repos r on r.id = d.repo_id
      where d.changed_at >= ${since.toISOString()}
      order by d.changed_at desc
      limit ${limit}`);
    return result.rows.map((row) => ({
      repo: row.repo,
      repoUrl: row.repo_url,
      commit: row.commit,
      path: row.path,
      title: row.title,
      updatedAt: new Date(row.updated_at),
    }));
  }
}
