/**
 * GET /search: the search box of the web app.
 *
 * Examples:
 *   /search?q=bloom filter                          hybrid search over everything
 *   /search?q=useCallback&mode=keyword              exact words only
 *   /search?q=graph cycle&repo=DSA&kind=notes       only DSA notes
 *   /search?q=&...                                  400 "Type something to search for"
 *   vector/hybrid while Ollama is down             503 with a hint to use keyword mode
 */
import {
  BadRequestException,
  Controller,
  Get,
  Query,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SearchQuerySchema, type SearchResponse } from '@preppilot/shared';
import { z } from 'zod';
import { EmbeddingUnavailableError, SearchService } from './search.service';

/** Serves GET /search. */
@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  /** Validates the query string, runs the search, and turns "Ollama is down" into a 503. */
  @Get()
  async find(@Query() raw: Record<string, unknown>): Promise<SearchResponse> {
    const parsed = SearchQuerySchema.safeParse({ ...raw, repos: toList(raw.repo) });
    if (!parsed.success) throw new BadRequestException(z.prettifyError(parsed.error));
    try {
      return await this.search.search(parsed.data);
    } catch (error) {
      if (error instanceof EmbeddingUnavailableError)
        throw new ServiceUnavailableException(error.message);
      throw error;
    }
  }
}

/** `repo=DSA&repo=NodeJs` and `repo=DSA,NodeJs` both become ['DSA', 'NodeJs']. */
function toList(value: unknown): string[] {
  const values = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return values
    .flatMap((v) => String(v).split(','))
    .map((v) => v.trim())
    .filter((v) => v !== '');
}
