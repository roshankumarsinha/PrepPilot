/**
 * REST endpoints for the Interview and Progress pages. Interviews are run by Claude through the
 * MCP tools; these endpoints only read them.
 *
 * Examples:
 *   GET /interviews/rounds   -> the rounds in repos.yaml, with how many topics each has
 *   GET /interviews?limit=20 -> the latest interviews with their scores
 *   GET /interviews/7        -> interview 7: questions, answers, sources and tool calls (404 if none)
 *   GET /progress            -> spaced-repetition state, heatmap and score trend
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
import type { InterviewDetail, InterviewSummary, ProgressResponse, Round } from '@preppilot/shared';
import { z } from 'zod';
import { InterviewNotFoundError, InterviewService } from './interview.service';

/** Query string of GET /interviews: limit (1-100, default 30). */
const ListQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(30) });

/** Serves GET /interviews, /interviews/rounds, /interviews/:id and /progress. */
@Controller()
export class InterviewController {
  constructor(private readonly interviews: InterviewService) {}

  /** The interview rounds from repos.yaml. */
  @Get('interviews/rounds')
  rounds(): Promise<Round[]> {
    return this.interviews.listRounds();
  }

  /** The latest interviews, newest first. */
  @Get('interviews')
  list(@Query() query: Record<string, unknown>): Promise<InterviewSummary[]> {
    const parsed = ListQuerySchema.safeParse(query);
    if (!parsed.success) throw new BadRequestException(z.prettifyError(parsed.error));
    return this.interviews.list(parsed.data.limit);
  }

  /** One interview in full (404 if it does not exist). */
  @Get('interviews/:id')
  async detail(@Param('id', ParseIntPipe) id: number): Promise<InterviewDetail> {
    try {
      return await this.interviews.detail(id);
    } catch (error) {
      if (error instanceof InterviewNotFoundError) throw new NotFoundException(error.message);
      throw error;
    }
  }

  /** Spaced-repetition state per topic, the heatmap and the score trend. */
  @Get('progress')
  progress(): Promise<ProgressResponse> {
    return this.interviews.progress();
  }
}
