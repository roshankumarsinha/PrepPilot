/**
 * REST endpoints for reading notes. The MCP tools get_chunk, list_topics and
 * get_changes_since call the same NotesService.
 *
 * Examples:
 *   GET /chunks/42                  -> one chunk in full (404 if there is no chunk 42)
 *   GET /topics?repo=DSA            -> what the DSA notes cover
 *   GET /changes?since=2026-11-25   -> notes changed since 25 Nov (400 for a bad date)
 */
import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import type { ChangesResponse, ChunkResponse, TopicsResponse } from '@preppilot/shared';
import { parseSince } from './parse-since';
import { ChunkNotFoundError, NotesService } from './notes.service';

/** Serves GET /chunks/:id, /topics and /changes. */
@Controller()
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  /** One chunk in full (404 if it does not exist). */
  @Get('chunks/:id')
  async chunk(@Param('id', ParseIntPipe) id: number): Promise<ChunkResponse> {
    try {
      return await this.notes.getChunk(id);
    } catch (error) {
      if (error instanceof ChunkNotFoundError) throw new NotFoundException(error.message);
      throw error;
    }
  }

  /** What the notes cover, optionally for one repo. */
  @Get('topics')
  topics(@Query('repo') repo?: string): Promise<TopicsResponse> {
    return this.notes.listTopics(repo === '' ? undefined : repo);
  }

  /** Notes edited since a date or span (400 if `since` cannot be read). */
  @Get('changes')
  changes(@Query('since') since?: string): Promise<ChangesResponse> {
    const date = parseSince(since ?? '');
    if (!date) throw new BadRequestException('since must be a date like 2026-11-25 or "7 days"');
    return this.notes.changesSince(date);
  }
}
