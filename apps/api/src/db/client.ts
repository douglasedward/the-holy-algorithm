import { attachDatabasePool } from '@vercel/functions';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { log } from '../lib/log';
import * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;

let db: Db | undefined;

/** The API is deployed without a setting it needs. */
export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

/**
 * The API's database: one small `pg` pool per function instance, made on first use.
 * `attachDatabasePool` keeps a Vercel Fluid instance alive just long enough to close idle
 * connections before it's suspended; elsewhere it does nothing. See "Stack" in
 * context/architecture.md.
 */
export function getDb(): Db {
  if (!db) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new ConfigError('DATABASE_URL is not set');
    const pool = new Pool({ connectionString, max: 5, idleTimeoutMillis: 5_000 });
    // An idle client can lose its connection; without a listener that would crash the
    // process. The next query gets a fresh client.
    pool.on('error', (error) =>
      log({ level: 'error', msg: 'pg pool error', error: error.message }),
    );
    attachDatabasePool(pool);
    db = drizzle({ client: pool, schema });
  }
  return db;
}
