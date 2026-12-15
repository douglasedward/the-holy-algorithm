// Vitest global setup: a fresh `lamp_api_test` for the route tests. It drops the schema,
// applies the committed drizzle migrations, and loads fixtures/api/bible-sample.json
// (pipeline output, written by pipeline/tests/fixtures/write_api_fixtures.py) and the
// approved fixtures/api/content-sample.json (write_content_fixtures.py), then publishes
// that content once, to a store in memory, as pack version 1. Without
// API_TEST_DATABASE_URL it does nothing, and the database tests skip themselves.
import { readFile } from 'node:fs/promises';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';
import { publishPacks } from '../services/packs/publish';
import { memoryStore } from '../test/memory-store';
import * as schema from './schema';

const MIGRATIONS = new URL('./migrations', import.meta.url).pathname;
const SAMPLE = new URL('../../../../fixtures/api/bible-sample.json', import.meta.url);
const CONTENT = new URL('../../../../fixtures/api/content-sample.json', import.meta.url);

// Every `drafts` column but the generated `id`.
const DRAFT_COLUMNS = [
  'kind',
  'group_key',
  'item_key',
  'position',
  'osis',
  'source',
  'rationale',
  'payload',
  'status',
  'model',
  'prompt_version',
  'run_id',
  'created_at',
  'reviewed_at',
].join(', ');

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
    const content: { drafts: unknown[] } = JSON.parse(await readFile(CONTENT, 'utf-8'));
    content.drafts.push({
      kind: 'context',
      group_key: 'PHP.4.6',
      item_key: 'PHP.4.6',
      position: 1,
      osis: 'PHP.4.6',
      source: 'test_fixture',
      rationale: 'Synthetic API test context',
      payload: {
        about: 'Synthetic context used only by the API route tests.',
        relatedVerses: ['PHP.4.7'],
      },
      status: 'approved',
      model: 'test',
      prompt_version: 'test',
      run_id: 'context-route-test',
      created_at: '2026-12-15T00:00:00.000Z',
      reviewed_at: '2026-12-15T00:00:00.000Z',
    });
    await client.query(
      `INSERT INTO drafts (${DRAFT_COLUMNS}) SELECT ${DRAFT_COLUMNS} ` +
        'FROM json_populate_recordset(NULL::drafts, $1::json)',
      [JSON.stringify(content.drafts)],
    );
    await client.query('COMMIT');
    await publishPacks(drizzle({ client, schema }), memoryStore());
  } finally {
    await client.end();
  }
}
