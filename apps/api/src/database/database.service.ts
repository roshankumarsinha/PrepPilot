/**
 * The single connection to Postgres, shared by the whole app.
 *
 * Why: opening a connection is slow, so we keep a POOL of up to 10 and reuse them.
 * `db` is the Drizzle client used for every query; `ping()` is the health check.
 *
 * Example: index.repository.ts does `this.database.db.select().from(repos)`.
 */
import { Inject, Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { ENV } from '../config/config.module';
import * as schema from './schema';
import type { Env } from '../config/env';

/** The Drizzle client type, aware of every table in schema.ts (typed queries). */
export type Database = NodePgDatabase<typeof schema>;

/** Owns the Postgres connection pool and the Drizzle client built on it. */
@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  /** Writes warnings, e.g. when an idle connection is lost. */
  private readonly logger = new Logger(DatabaseService.name);
  /** Up to 10 reusable Postgres connections. Also used directly for raw SQL (advisory locks, NOTIFY). */
  readonly pool: Pool;
  /** Typed query builder over the pool. Example: `db.select().from(repos)`. */
  readonly db: Database;

  constructor(@Inject(ENV) env: Env) {
    this.pool = new Pool({
      connectionString: env.DATABASE_URL,
      max: 10,
      connectionTimeoutMillis: 2_000,
    });
    // An idle client loses its connection when Postgres restarts or stops. pg reports that
    // as an 'error' event on the pool, which crashes the process if nobody listens. The pool
    // discards the broken client and reconnects on the next query, so a warning is enough.
    this.pool.on('error', (error) => {
      this.logger.warn(`Idle database connection lost: ${error.message}`);
    });
    this.db = drizzle({ client: this.pool, schema });
  }

  /** Runs a trivial query; resolves if the database answers, rejects otherwise. */
  async ping(): Promise<void> {
    await this.db.execute(sql`select 1`);
  }

  /** Closes every connection when the app stops, so Postgres is not left with dangling sessions. */
  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
