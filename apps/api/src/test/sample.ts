// The sample rows the database tests run against, read from the committed fixture so
// expected verse text is pipeline output, never typed by hand.
import { readFileSync } from 'node:fs';
import { Client } from 'pg';

interface SampleVerse {
  translation_id: string;
  osis: string;
  text: string | null;
  omitted: boolean;
}

interface SampleChapter {
  translation_id: string;
  osis: string;
  verse_count: number;
  superscription: string | null;
}

interface Sample {
  chapters: SampleChapter[];
  verses: SampleVerse[];
}

const sample: Sample = JSON.parse(
  readFileSync(new URL('../../../../fixtures/api/bible-sample.json', import.meta.url), 'utf-8'),
);

/** Whether the database tests can run; they skip without the test database. */
export const hasTestDatabase = Boolean(process.env.API_TEST_DATABASE_URL);

export function verseText(translation: string, osis: string): string {
  const verse = sample.verses.find((v) => v.translation_id === translation && v.osis === osis);
  if (!verse?.text) throw new Error(`no text for ${translation} ${osis} in the sample`);
  return verse.text;
}

export function chapter(translation: string, osis: string): SampleChapter {
  const found = sample.chapters.find((c) => c.translation_id === translation && c.osis === osis);
  if (!found) throw new Error(`no ${translation} ${osis} in the sample`);
  return found;
}

export async function withNoCurrentPack(test: () => Promise<void>): Promise<void> {
  const url = process.env.API_TEST_DATABASE_URL;
  if (!url) throw new Error('API_TEST_DATABASE_URL is required');
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('UPDATE pack_versions SET current = false');
    await test();
  } finally {
    try {
      await client.query('UPDATE pack_versions SET current = true WHERE version = 1');
    } finally {
      await client.end();
    }
  }
}
