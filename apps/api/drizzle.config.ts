/**
 * Settings for drizzle-kit, the tool that manages database migrations.
 *
 * Used by:
 *   pnpm db:migrate   -> applies the SQL files in apps/api/drizzle to your database
 *   pnpm db:generate  -> creates a new SQL file after you change schema.ts
 *   pnpm db:studio    -> opens a browser view of your tables
 */
import { resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

loadDotenv({ path: resolve(__dirname, '../../.env'), quiet: true });

/** The database migrations run against; read from the repo-root .env (DATABASE_URL). */
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set (copy .env.example to .env)');

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema.ts',
  out: './drizzle',
  dbCredentials: { url },
  strict: true,
});
