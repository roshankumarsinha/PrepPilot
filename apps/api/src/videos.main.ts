/**
 * ENTRY POINT 3: the `pnpm videos` command line tool (Phase 1b).
 *
 * Looks up the title and channel of every new YouTube link in your notes, then prints how
 * many videos are in each status, e.g.  fetched 130 | gone 0
 * Exits with code 1 on errors (e.g. a sync is already running).
 */
import { NestFactory } from '@nestjs/core';
import { CliModule } from './cli.module';
import { VideosRepository } from './videos/videos.repository';
import { VideosService } from './videos/videos.service';

/** Looks up new videos, prints the status counts, and exits. */
async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(CliModule);
  app.useLogger(['log', 'warn', 'error']);
  app.enableShutdownHooks();
  try {
    await app.get(VideosService).fetchNow();
    const counts = await app.get(VideosRepository).countByStatus();
    console.table(Object.fromEntries(counts.map(({ status, count }) => [status, count])));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

void main();
