// Vitest global setup: a fresh `lamp_api_test` for the route tests. It drops the schema,
// applies the committed drizzle migrations, and loads fixtures/api/bible-sample.json
// (pipeline output, written by pipeline/tests/fixtures/write_api_fixtures.py). Without
// API_TEST_DATABASE_URL it does nothing, and the database tests skip themselves.
import { readFile } from 'node:fs/promises';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';

const MIGRATIONS = new URL('./migrations', import.meta.url).pathname;
const SAMPLE = new URL('../../../../fixtures/api/bible-sample.json', import.meta.url);

// Parents before children, as `lamp load` writes them.
const TABLES = ['translations', 'books', 'chapters', 'verses', 'datasets', 'dataset_files'];

export default async function setup(): Promise<void> {
  const url = process.env.API_TEST_DATABASE_URL;
  if (!url) return;

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('DROP SCHEMA IF EXISTS drizzle CASCADE');
    await client.query('DROP SCHEMA public CASCADE');
    await client.query('CREATE SCHEMA public');
    await migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS });

    const sample: Record<string, unknown[]> = JSON.parse(await readFile(SAMPLE, 'utf-8'));
    await client.query('BEGIN');
    for (const table of TABLES) {
      // The fixture's keys are the column names, so each table takes its rows as they are.
      await client.query(
        `INSERT INTO ${table} SELECT * FROM json_populate_recordset(NULL::${table}, $1::json)`,
        [JSON.stringify(sample[table] ?? [])],
      );
    }
    await client.query('COMMIT');
  } finally {
    await client.end();
  }
}
