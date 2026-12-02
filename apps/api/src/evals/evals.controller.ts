/**
 * The HTTP endpoints for retrieval evals.
 *
 * Examples:
 *   POST /evals/run                          -> 202 {"started":true,"runId":4} (runs in background)
 *   POST /evals/run {"modes":["hybrid"]}     -> only hybrid search
 *   POST /evals/run (while one is running)   -> 409 "An eval run is already in progress"
 *   POST /evals/run (evals.yaml broken)      -> 400 with every broken case listed
 *   GET  /evals/runs?limit=20                -> the latest runs with their scores
 *   GET  /evals/runs/4                       -> run 4 with every question's top 10 results
 *
 * The controller stays thin: the real work is in EvalsService.
 */
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  StartEvalsSchema,
  type EvalRunDetail,
  type EvalRunSummary,
  type EvalStarted,
} from '@preppilot/shared';
import { z } from 'zod';
import { EvalsConfigError } from './evals-config';
import { EvalRunNotFoundError, EvalsBusyError, EvalsService } from './evals.service';

/** Query string of GET /evals/runs: limit (1-200, default 50). */
const ListQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) });

/** Serves POST /evals/run, GET /evals/runs and GET /evals/runs/:id. */
@Controller('evals')
export class EvalsController {
  constructor(private readonly evals: EvalsService) {}

  /** Starts an eval run in the background; 409 if one is running, 400 if evals.yaml is broken. */
  @Post('run')
  @HttpCode(HttpStatus.ACCEPTED)
  async start(@Body() body: unknown): Promise<EvalStarted> {
    const parsed = StartEvalsSchema.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException(z.prettifyError(parsed.error));
    try {
      const runId = await this.evals.start({ trigger: 'manual', modes: parsed.data.modes });
      return { started: true, runId };
    } catch (error) {
      if (error instanceof EvalsBusyError) throw new ConflictException(error.message);
      if (error instanceof EvalsConfigError) throw new BadRequestException(error.message);
      throw error;
    }
  }

  /** The latest runs, newest first. */
  @Get('runs')
  list(@Query() query: Record<string, unknown>): Promise<EvalRunSummary[]> {
    const parsed = ListQuerySchema.safeParse(query);
    if (!parsed.success) throw new BadRequestException(z.prettifyError(parsed.error));
    return this.evals.list(parsed.data.limit);
  }

  /** One run with every question's result (404 if it does not exist). */
  @Get('runs/:id')
  async detail(@Param('id', ParseIntPipe) id: number): Promise<EvalRunDetail> {
    try {
      return await this.evals.detail(id);
    } catch (error) {
      if (error instanceof EvalRunNotFoundError) throw new NotFoundException(error.message);
      throw error;
    }
  }
}
