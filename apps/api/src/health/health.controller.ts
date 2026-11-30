/**
 * The `GET /health` endpoint.
 *
 * Why: one URL that says "is everything working?" The web page calls it every
 * 10 seconds and shows the result.
 *
 * Example:
 *   everything up   -> HTTP 200 {"status":"ok", ...}
 *   Ollama stopped  -> HTTP 503 {"status":"degraded", "ollama":{"status":"down","error":"..."}}
 */
import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { HealthResponse } from '@preppilot/shared';
import type { Response } from 'express';
import { HealthService } from './health.service';

/** Serves GET /health. */
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** 200 when every dependency is up, 503 otherwise; the body has the same shape either way. */
  @Get()
  async check(@Res({ passthrough: true }) res: Response): Promise<HealthResponse> {
    const result = await this.health.check();
    res.status(result.status === 'ok' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }
}
