/**
 * HTTP endpoints for YouTube videos.
 *
 * Examples:
 *   GET  /videos                 -> every video linked from your notes, with its title
 *   GET  /videos?status=gone     -> videos that are deleted or private (fix these links)
 *   POST /videos/fetch           -> 202, looks up new videos in the background
 *   POST /videos/fetch (busy)    -> 409 "A sync is already running"
 */
import {
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import { VideoStatusSchema, type VideoSummary } from '@preppilot/shared';
import { z } from 'zod';
import { SyncBusyError } from '../sync/sync.types';
import { VideosRepository } from './videos.repository';
import { VideosService } from './videos.service';

const ListQuerySchema = z.object({
  status: VideoStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(200),
});

@Controller('videos')
export class VideosController {
  constructor(
    private readonly service: VideosService,
    private readonly repository: VideosRepository,
  ) {}

  @Get()
  list(@Query() query: Record<string, unknown>): Promise<VideoSummary[]> {
    const parsed = ListQuerySchema.safeParse(query);
    if (!parsed.success) throw new BadRequestException(z.prettifyError(parsed.error));
    return this.repository.list(parsed.data);
  }

  @Post('fetch')
  @HttpCode(HttpStatus.ACCEPTED)
  async fetch(): Promise<{ started: true }> {
    try {
      await this.service.start();
    } catch (error) {
      if (error instanceof SyncBusyError) throw new ConflictException(error.message);
      throw error;
    }
    return { started: true };
  }
}
