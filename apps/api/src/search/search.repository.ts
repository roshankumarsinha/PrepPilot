/**
 * The SQL behind search, in one place.
 *
 *   vectorMatches  -> closest chunks by MEANING (pgvector, cosine distance, HNSW index)
 *   keywordMatches -> chunks containing the WORDS (Postgres full-text search, GIN index)
 *   details        -> everything needed to show a result (repo, path, GitHub link, snippet)
 *
 * Both match functions apply the same filters (repo, notes/videos, path prefix).
 */
import { Injectable } from '@nestjs/common';
import type { SearchKind } from '@preppilot/shared';
import { sql, type SQL } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';

/** Narrowing applied to both searches: repo names, notes or videos, and a path prefix. */
export interface SearchFilters {
  repos: string[];
  kind: SearchKind;
  pathPrefix?: string;
}

/** Everything known about one matched chunk, ready to become a search result. */
export interface ChunkDetails {
  id: number;
  headingPath: string[];
  contentHash: string;
  startLine: number;
  endLine: number;
  path: string;
  problemKey: string | null;
  repoId: number | null;
  repo: string | null;
  repoUrl: string | null;
  commit: string | null;
  videoUrl: string | null;
  videoTitle: string | null;
  videoChannel: string | null;
  snippet: string;
}

/**
 * HNSW looks at this many candidates per search. The default (40) is lower than the 50
 * results we ask for, which would silently cut lists short.
 */
const HNSW_EF_SEARCH = 100;

/** \u0001 / \u0002 mark matched words; the web app turns them into bold text. */
const HEADLINE_OPTIONS =
  'StartSel=\u0001, StopSel=\u0002, MaxWords=35, MinWords=15, MaxFragments=2, FragmentDelimiter=" … "';

/** Runs the search SQL (see the header). */
@Injectable()
export class SearchRepository {
  constructor(private readonly database: DatabaseService) {}

  /** Chunk ids closest in meaning to `embedding`, best first, with their cosine similarity. */
  async vectorMatches(
    embedding: number[],
    filters: SearchFilters,
    limit: number,
  ): Promise<{ id: number; similarity: number }[]> {
    const vector = `[${embedding.join(',')}]`;
    return this.database.db.transaction(async (tx) => {
      await tx.execute(sql.raw(`set local hnsw.ef_search = ${HNSW_EF_SEARCH}`));
      const result = await tx.execute<{ id: number; similarity: number }>(sql`
        select c.id, 1 - (c.embedding <=> ${vector}::vector) as similarity
        from chunks c
        join documents d on d.id = c.document_id
        left join repos r on r.id = d.repo_id
        where c.embedding is not null and ${this.filterSql(filters)}
        order by c.embedding <=> ${vector}::vector
        limit ${limit}`);
      return result.rows.map((row) => ({ id: row.id, similarity: row.similarity }));
    });
  }

  /**
   * Chunk ids containing ANY of the words of `query`, best first.
   *
   * Example: "how does a bloom filter avoid false negatives"
   *   -> 'bloom' | 'filter' | 'avoid' | 'fals' | 'negat'   (stop words dropped, words stemmed)
   * Requiring ALL words would miss the Bloom Filter notes, which never say "avoid".
   *
   * Ranking: first by how many DIFFERENT query words a chunk contains, then by Postgres's
   * text rank (which favours headings and words close together). Text rank alone put code
   * full of `Node` above the Event Loop notes for "what is the event loop in node".
   */
  async keywordMatches(query: string, filters: SearchFilters, limit: number): Promise<number[]> {
    const tsquery = anyWordQuery(query);
    const result = await this.database.db.execute<{ id: number }>(sql`
      select c.id
      from chunks c
      join documents d on d.id = c.document_id
      left join repos r on r.id = d.repo_id
      where c.tsv @@ ${tsquery} and ${this.filterSql(filters)}
      order by
        (select count(*) from unnest(tsvector_to_array(c.tsv)) as word
          where word = any(tsvector_to_array(to_tsvector('english', ${query})))) desc,
        ts_rank_cd(c.tsv, ${tsquery}) desc,
        c.id
      limit ${limit}`);
    return result.rows.map((row) => row.id);
  }

  /** Everything needed to display these chunks, with a snippet around the query's words. */
  async details(ids: number[], query: string): Promise<Map<number, ChunkDetails>> {
    if (ids.length === 0) return new Map();
    const result = await this.database.db.execute<{
      id: number;
      heading_path: string[];
      content_hash: string;
      start_line: number;
      end_line: number;
      path: string;
      problem_key: string | null;
      repo_id: number | null;
      repo: string | null;
      repo_url: string | null;
      commit: string | null;
      video_url: string | null;
      video_title: string | null;
      video_channel: string | null;
      snippet: string;
    }>(sql`
      select c.id, c.heading_path, c.content_hash, c.start_line, c.end_line,
        d.path, d.problem_key, d.repo_id,
        r.name as repo, r.url as repo_url, r.last_indexed_sha as commit,
        v.url as video_url, v.title as video_title, v.channel as video_channel,
        ts_headline('english', c.content, ${anyWordQuery(query)}, ${HEADLINE_OPTIONS}) as snippet
      from chunks c
      join documents d on d.id = c.document_id
      left join repos r on r.id = d.repo_id
      left join videos v on v.id = d.video_id
      where c.id in (${sql.join(
        ids.map((id) => sql`${id}`),
        sql`, `,
      )})`);
    return new Map(
      result.rows.map((row) => [
        row.id,
        {
          id: row.id,
          headingPath: row.heading_path,
          contentHash: row.content_hash,
          startLine: row.start_line,
          endLine: row.end_line,
          path: row.path,
          problemKey: row.problem_key,
          repoId: row.repo_id,
          repo: row.repo,
          repoUrl: row.repo_url,
          commit: row.commit,
          videoUrl: row.video_url,
          videoTitle: row.video_title,
          videoChannel: row.video_channel,
          snippet: row.snippet,
        },
      ]),
    );
  }

  /** The WHERE conditions for the filters, e.g. `r.name in ('DSA') and d.path like 'Graph/%'`. */
  private filterSql(filters: SearchFilters): SQL {
    const conditions: SQL[] = [sql`true`];
    if (filters.kind === 'notes') conditions.push(sql`d.repo_id is not null`);
    if (filters.kind === 'videos') conditions.push(sql`d.video_id is not null`);
    if (filters.repos.length > 0) {
      conditions.push(
        sql`r.name in (${sql.join(
          filters.repos.map((name) => sql`${name}`),
          sql`, `,
        )})`,
      );
    }
    if (filters.pathPrefix)
      conditions.push(sql`d.path like ${`${escapeLike(filters.pathPrefix)}%`}`);
    return sql.join(conditions, sql` and `);
  }
}

/**
 * A tsquery matching ANY word of `text`. websearch_to_tsquery parses search-box text safely
 * (it never fails on symbols, and "quoted phrases" stay phrases); its AND (&) becomes OR (|).
 * Only stop words (e.g. "the a of") give an empty query, which simply matches nothing.
 */
function anyWordQuery(text: string): SQL {
  return sql`replace(websearch_to_tsquery('english', ${text})::text, ' & ', ' | ')::tsquery`;
}

/** Makes `%` and `_` in a path prefix literal characters for LIKE. */
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}
