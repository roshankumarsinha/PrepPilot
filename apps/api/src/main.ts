/**
 * ENTRY POINT 1: starts the HTTP server (what `pnpm dev` runs).
 *
 * Why: something has to boot NestJS, read the port from .env and start listening.
 *
 * Example: `pnpm dev` -> this file -> "API listening on http://localhost:3000".
 * Then `curl localhost:3000/health` reaches HealthController.
 */
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ENV } from './config/config.module';
import type { Env } from './config/env';

/** Creates the NestJS app, enables graceful shutdown and starts listening on PORT. */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  const { PORT } = app.get<Env>(ENV);
  await app.listen(PORT);
  Logger.log(`API listening on http://localhost:${PORT}`, 'Bootstrap');
}

void bootstrap();
