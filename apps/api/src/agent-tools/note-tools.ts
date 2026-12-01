/**
 * The four tools Claude uses to work with the notes, built on the same services as the
 * REST API (search -> SearchService, the rest -> NotesService).
 *
 *   search_notes       find the chunks that answer a question (hybrid search)
 *   get_chunk          read one chunk in full, then the next/previous one if needed
 *   list_topics        see what the notes cover before searching
 *   get_changes_since  see which notes were added or changed recently
 *
 * Every tool here is read-only: nothing Claude reads (including text inside the notes) can make
 * it change data. (The interview tools, which do store answers, are in interview/interview-tools.ts.)
 */
import { Injectable } from '@nestjs/common';
import { SearchKindSchema, SearchModeSchema, type SearchResult } from '@preppilot/shared';
import { z } from 'zod';
import { NotesService } from '../notes/notes.service';
import { parseSince } from '../notes/parse-since';
import { SearchService } from '../search/search.service';
import type { AgentTool, ToolOutput } from './agent-tool';

/** Thrown for a bad argument Claude can fix (e.g. an unreadable date); shown to Claude as-is. */
export class ToolInputError extends Error {
  /** Shown in logs and stack traces as the error's type (subclasses use their own name). */
  override readonly name: string = 'ToolInputError';
}

/** Arguments of search_notes. Example: { query: "consistent hashing", repo: "DSA", limit: 5 }. */
const SearchInput = z.object({
  query: z.string().min(1).max(500).describe('The question or keywords, in plain words'),
  mode: SearchModeSchema.optional().describe(
    'hybrid (default): meaning + exact words; vector: meaning only; keyword: exact words only',
  ),
  repo: z.string().optional().describe('Only search this repo (names come from list_topics)'),
  kind: SearchKindSchema.optional().describe('all (default), notes, or videos'),
  limit: z.number().int().min(1).max(20).optional().describe('How many results (default 8)'),
});
/** Arguments of get_chunk. Example: { chunkId: 771 }. */
const ChunkInput = z.object({
  chunkId: z.number().int().positive().describe('The chunk id shown in search results'),
});
/** Arguments of list_topics. Example: {} or { repo: "NodeJs" }. */
const TopicsInput = z.object({
  repo: z.string().optional().describe('Only this repo; omit for all repos'),
});
/** Arguments of get_changes_since. Example: { since: "7 days" }. */
const ChangesInput = z.object({
  since: z.string().min(1).describe('A date like 2026-11-25, or a span like "7 days" or "2 weeks"'),
});

/** Builds the four tools on top of SearchService and NotesService. */
@Injectable()
export class NoteTools {
  constructor(
    private readonly search: SearchService,
    private readonly notes: NotesService,
  ) {}

  /** All four tools, in the order clients list them. */
  all(): AgentTool[] {
    return [
      this.searchNotes(),
      this.getChunk(),
      this.listTopics(),
      this.getChangesSince(),
    ] as AgentTool[];
  }

  /** search_notes: hybrid search, results formatted with heading, chunk id, link and snippet. */
  private searchNotes(): AgentTool<typeof SearchInput> {
    return {
      name: 'search_notes',
      title: 'Search notes',
      description:
        "Search the user's interview-prep notes (system design, DSA, AI, Node.js, NestJS, JavaScript, React) " +
        'and the YouTube videos linked from them. Returns the best-matching chunks with their heading path, ' +
        'a snippet, a chunk id and a link to the exact lines on GitHub. Use it first for any question about ' +
        'what the notes say; then read promising chunks in full with get_chunk.',
      inputSchema: SearchInput,
      run: async (input) => {
        const { results } = await this.search.search({
          q: input.query,
          mode: input.mode ?? 'hybrid',
          kind: input.kind ?? 'all',
          repos: input.repo ? [input.repo] : [],
          limit: input.limit ?? 8,
        });
        return {
          text:
            results.length === 0
              ? `No notes match "${input.query}".`
              : results.map(formatResult).join('\n\n'),
          summary:
            results.length === 0
              ? 'no results'
              : `${String(results.length)} results, top: ${results[0]?.headingPath.join(' > ') ?? ''}`,
        };
      },
    };
  }

  /** get_chunk: one chunk in full, with its source link and its neighbours' ids. */
  private getChunk(): AgentTool<typeof ChunkInput> {
    return {
      name: 'get_chunk',
      title: 'Read a chunk',
      description:
        'Read one chunk of the notes in full, by the chunk id from search_notes. Also returns the ids of the ' +
        'previous and next chunks in the same note, to keep reading when an answer continues.',
      inputSchema: ChunkInput,
      run: async ({ chunkId }) => {
        const chunk = await this.notes.getChunk(chunkId);
        const source =
          chunk.source.type === 'video'
            ? `YouTube video: ${chunk.source.url}`
            : `${chunk.source.repo}/${chunk.source.path}, lines ${String(chunk.lines.start)}-${String(chunk.lines.end)}` +
              (chunk.source.url ? ` — ${chunk.source.url}` : '');
        const around = `Previous chunk: ${chunk.previousChunkId ?? 'none'} · Next chunk: ${chunk.nextChunkId ?? 'none'}`;
        return {
          text: `# ${chunk.headingPath.join(' > ')}\nSource: ${source}\n\n${chunk.content}\n\n${around}`,
          summary: `${chunk.headingPath.join(' > ')} (${String(chunk.content.length)} chars)`,
        };
      },
    };
  }

  /** list_topics: each repo with its biggest sections, as a short outline. */
  private listTopics(): AgentTool<typeof TopicsInput> {
    return {
      name: 'list_topics',
      title: 'List topics',
      description:
        'Outline of what the notes cover: each repo with its description and its main sections. Use it to ' +
        'learn the repo names and to see whether a subject is covered before searching.',
      inputSchema: TopicsInput,
      run: async ({ repo }) => {
        const { repos, videos } = await this.notes.listTopics(repo);
        const lines = repos.map((r) => {
          const sections = r.sections
            .map(
              (s) =>
                `  - ${s.title} (${String(s.chunks)} chunks)${s.subsections.length ? `: ${s.subsections.join(', ')}` : ''}`,
            )
            .join('\n');
          return `## ${r.repo} — ${String(r.chunks)} chunks\n${r.description ?? ''}\n${sections}`;
        });
        lines.push(
          `Plus ${String(videos)} YouTube videos linked from the notes (search with kind: videos).`,
        );
        return {
          text:
            repos.length === 0 && repo ? `There is no repo named "${repo}".` : lines.join('\n\n'),
          summary: `${String(repos.length)} repos, ${String(repos.reduce((sum, r) => sum + r.chunks, 0))} chunks`,
        };
      },
    };
  }

  /** get_changes_since: notes edited since a date or span, newest first, with links. */
  private getChangesSince(): AgentTool<typeof ChangesInput> {
    return {
      name: 'get_changes_since',
      title: 'Recent changes',
      description:
        'Which notes were added or changed since a date ("2026-11-25") or for a span ("7 days"), newest ' +
        'first, with links. Use it for questions like "what did I add to my notes this week?".',
      inputSchema: ChangesInput,
      run: async ({ since }) => {
        const date = parseSince(since);
        if (!date)
          throw new ToolInputError(`Cannot read the date "${since}". Use 2026-11-25 or "7 days".`);
        const changes = await this.notes.changesSince(date);
        const lines = changes.documents.map(
          (d) =>
            `- ${d.repo}/${d.path} ("${d.title}"), changed ${d.updatedAt.slice(0, 10)}${d.url ? ` — ${d.url}` : ''}`,
        );
        return {
          text:
            lines.length === 0
              ? `No notes changed since ${changes.since.slice(0, 10)}.`
              : `Notes changed since ${changes.since.slice(0, 10)}:\n${lines.join('\n')}`,
          summary: `${String(changes.documents.length)} notes changed since ${changes.since.slice(0, 10)}`,
        };
      },
    };
  }
}

/** One search result as Claude reads it: heading, chunk id, source link and snippet. */
function formatResult(result: SearchResult, index: number): string {
  const source =
    result.source.type === 'video'
      ? `YouTube video${result.source.channel ? ` by ${result.source.channel}` : ''}: ${result.source.url}`
      : `${result.source.repo}/${result.source.path}, lines ${String(result.lines.start)}-${String(result.lines.end)}` +
        (result.source.url ? ` — ${result.source.url}` : '');
  const also = result.alsoIn.length
    ? `\n   Also in: ${result.alsoIn.map((a) => a.label).join(', ')}`
    : '';
  const snippet = result.snippet
    .replaceAll(MATCH_START, '')
    .replaceAll(MATCH_END, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${String(index + 1)}. ${result.headingPath.join(' > ')} (chunk ${String(result.chunkId)})\n   Source: ${source}${also}\n   ${snippet}`;
}

/** The characters search snippets use to mark matched words (not needed in text for Claude). */
const MATCH_START = String.fromCharCode(1);
/** Marks the end of a matched word in a snippet (see MATCH_START). */
const MATCH_END = String.fromCharCode(2);

/** Returned by tools so the output type is checked in one place. */
export type { ToolOutput };
