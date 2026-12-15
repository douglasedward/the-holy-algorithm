import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

// drizzle-kit doesn't read .env on its own; use the same file as the dev server.
if (existsSync('.env')) process.loadEnvFile('.env');

// `db:generate` needs only the schema. `db:migrate` needs DATABASE_URL (Neon's direct,
// unpooled URL, or the local Postgres from docker-compose.yml).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
  strict: true,
  verbose: true,
});
