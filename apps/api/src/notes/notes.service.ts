/**
 * Reading the notes directly, for the get_chunk, list_topics and get_changes_since tools
 * (and their REST endpoints). Search lives in SearchService.
 *
 * Examples:
 *   getChunk(42)                -> the full text of chunk 42, its GitHub link, and the ids of
 *                                  the chunks before and after it (to keep reading)
 *   listTopics()                -> each repo with its main sections, e.g.
 *                                  "Some-Important-Concepts: Bloom Filter, Indexing, B-Trees..."
 *   changesSince('2026-11-25')  -> the notes added or changed since then, newest first
 */
import { Injectable } from '@nestjs/common';
import type { ChangesResponse, ChunkResponse, TopicsResponse } from '@preppilot/shared';
import { githubLineUrl } from '../search/github-link';
import { IndexRepository } from '../sync/index.repository';
import { NotesRepository } from './notes.repository';

/** Most sections listed per repo, and subsections per section, so the outline stays short. */
const MAX_SECTIONS = 25;
/** Most subsections listed per section in list_topics. */
const MAX_SUBSECTIONS = 12;
/** Most changed files returned by changesSince. */
const MAX_CHANGED_DOCUMENTS = 50;

/** Thrown when a chunk id does not exist (becomes a 404 or a tool error). */
export class ChunkNotFoundError extends Error {
  /** Shown in logs and stack traces as the error's type. */
  override readonly name = 'ChunkNotFoundError';
  constructor(readonly chunkId: number) {
    super(`There is no chunk with id ${String(chunkId)}`);
  }
}

/** Reads notes directly (see the header). */
@Injectable()
export class NotesService {
  constructor(
    private readonly notes: NotesRepository,
    private readonly index: IndexRepository,
  ) {}

  /** One chunk in full, with a link to its source and its neighbours' ids. */
  async getChunk(chunkId: number): Promise<ChunkResponse> {
    const chunk = await this.notes.chunk(chunkId);
    if (!chunk) throw new ChunkNotFoundError(chunkId);
    const { previous, next } = await this.notes.neighbours(chunk.documentId, chunk.ordinal);
    return {
      chunkId: chunk.id,
      headingPath: chunk.headingPath,
      content: chunk.content,
      source:
        chunk.videoUrl !== null
          ? {
              type: 'video',
              url: chunk.videoUrl,
              title: chunk.videoTitle,
              channel: chunk.videoChannel,
            }
          : {
              type: 'note',
              repo: chunk.repo ?? '',
              path: chunk.path,
              url:
                chunk.repoUrl && chunk.commit
                  ? githubLineUrl({
                      repoUrl: chunk.repoUrl,
                      commit: chunk.commit,
                      path: chunk.path,
                      startLine: chunk.startLine,
                      endLine: chunk.endLine,
                    })
                  : null,
            },
      lines: { start: chunk.startLine, end: chunk.endLine },
      previousChunkId: previous,
      nextChunkId: next,
    };
  }

  /** What the notes cover: per repo, its biggest sections and their subsections. */
  async listTopics(repo?: string): Promise<TopicsResponse> {
    const rows = await this.notes.outline(repo);
    const repos = new Map<string, TopicsResponse['repos'][number]>();
    for (const row of rows) {
      const entry = repos.get(row.repo) ?? {
        repo: row.repo,
        description: row.description,
        topics: row.topics,
        chunks: 0,
        sections: [],
      };
      entry.chunks += row.chunks;
      let section = entry.sections.find((s) => s.title === row.section);
      if (!section) {
        section = { title: row.section, chunks: 0, subsections: [] };
        entry.sections.push(section);
      }
      section.chunks += row.chunks;
      if (row.subsection && !section.subsections.includes(row.subsection)) {
        section.subsections.push(row.subsection);
      }
      repos.set(row.repo, entry);
    }
    for (const entry of repos.values()) {
      entry.sections = entry.sections
        .sort((a, b) => b.chunks - a.chunks)
        .slice(0, MAX_SECTIONS)
        .map((s) => ({ ...s, subsections: s.subsections.slice(0, MAX_SUBSECTIONS) }));
    }
    return { repos: [...repos.values()], videos: await this.notes.videoCount() };
  }

  /** Notes added or changed since `since`, and the syncs that brought the changes in. */
  async changesSince(since: Date): Promise<ChangesResponse> {
    const [documents, runs] = await Promise.all([
      this.notes.changedDocuments(since, MAX_CHANGED_DOCUMENTS),
      this.index.listRuns({ limit: 200 }),
    ]);
    return {
      since: since.toISOString(),
      documents: documents.map((d) => ({
        repo: d.repo,
        path: d.path,
        title: d.title,
        updatedAt: d.updatedAt.toISOString(),
        url: d.commit ? githubFileUrl(d.repoUrl, d.commit, d.path) : null,
      })),
      syncRuns: runs.filter((r) => new Date(r.startedAt) >= since && r.filesChanged > 0),
    };
  }
}

/** Link to a whole file on GitHub (line 1 onward), pinned to `commit`. */
function githubFileUrl(repoUrl: string, commit: string, path: string): string | null {
  const url = githubLineUrl({ repoUrl, commit, path, startLine: 1, endLine: 1 });
  return url?.replace(/#L1$/, '') ?? null;
}
