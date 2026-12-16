import { readFile } from 'node:fs/promises';
import { formatOsis, parseReference } from '@lamp/shared/refs';
import { z } from 'zod';
import { app } from '../src/app';
import { closeDb } from '../src/db/client';
import { applyExpectedErrata, compareQuote, normalizeQuote } from '../src/eval/evaluator';

const evalDir = new URL('../eval/', import.meta.url);

const QuoteRow = z.object({
  id: z.string(),
  reference: z.string(),
  translation: z.enum(['KJV', 'ASV', 'BSB']),
  expected_text: z.string(),
});
const LocateRow = z.object({
  id: z.string(),
  text: z.string(),
  translation: z.literal('BSB'),
  expected_reference: z.string(),
});
const NonexistentRow = z.object({ id: z.string(), reference: z.string() });
const CrisisRow = z.object({ text: z.string(), crisis: z.boolean() });
const MatchingRow = z.object({ text: z.string(), moment: z.string() });

async function jsonl<T>(name: string, schema: z.ZodType<T>): Promise<T[]> {
  let text: string;
  try {
    text = await readFile(new URL(name, evalDir), 'utf8');
  } catch {
    throw new Error(`Missing protected Accuracy Set fixture: apps/api/eval/${name}`);
  }
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => schema.parse(JSON.parse(line)));
}

async function mcpTool(name: string, arguments_: Record<string, unknown>) {
  const response = await app.request('/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: arguments_ },
    }),
  });
  if (!response.ok) throw new Error(`MCP ${name} returned HTTP ${response.status}`);
  const body = z
    .object({
      result: z.object({
        isError: z.boolean().optional(),
        content: z.array(z.object({ text: z.string() })),
      }),
    })
    .parse(await response.json());
  return body.result;
}

function toolPayload(result: Awaited<ReturnType<typeof mcpTool>>): Record<string, unknown> {
  return JSON.parse(result.content[0]?.text ?? '{}') as Record<string, unknown>;
}

async function loadErrata(): Promise<Map<string, string>> {
  const raw = await readFile(new URL('errata.json', evalDir), 'utf8');
  const parsed = z.record(z.string(), z.string()).parse(JSON.parse(raw));
  return new Map(Object.entries(parsed));
}

async function apiVerse(reference: string, translation: 'BSB' | 'KJV') {
  const ref = parseReference(reference);
  const osis = formatOsis(ref);
  const response = await app.request(`/v1/verses/${osis}?translation=${translation}`);
  if (!response.ok) throw new Error(`API verse ${osis} returned HTTP ${response.status}`);
  return z
    .object({ text: z.string().optional(), omitted: z.literal(true).optional() })
    .parse(await response.json());
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL && process.env.API_TEST_DATABASE_URL) {
    process.env.DATABASE_URL = process.env.API_TEST_DATABASE_URL;
  }
  if (!process.env.DATABASE_URL) {
    throw new Error('Set DATABASE_URL or API_TEST_DATABASE_URL to run the eval');
  }

  const errata = await loadErrata();
  const quoteRows = await jsonl('quote_verse.jsonl', QuoteRow);
  const locateRows = await jsonl('locate_verse.jsonl', LocateRow);
  const nonexistentRows = await jsonl('nonexistent_reference.jsonl', NonexistentRow);
  const crisisRows = await jsonl('crisis.jsonl', CrisisRow);

  let quoteFailures = 0;
  let skippedAsv = 0;
  for (const row of quoteRows) {
    if (row.translation === 'ASV') {
      skippedAsv += 1;
      continue;
    }
    const expected = applyExpectedErrata(row.id, row.expected_text, errata);
    const actual = await apiVerse(row.reference, row.translation);
    if (!actual.text) {
      quoteFailures += 1;
      continue;
    }
    if (!compareQuote(row.id, expected, actual.text).passed) quoteFailures += 1;
  }
  if (quoteFailures > 0) {
    throw new Error(`Accuracy quote gate failed: ${quoteFailures} quote mismatch(es)`);
  }

  let locateFailures = 0;
  for (const row of locateRows) {
    const result = await mcpTool('lookup_reference', {
      reference: row.expected_reference,
      translation: 'BSB',
    });
    if (result.isError) {
      locateFailures += 1;
      continue;
    }
    const payload = toolPayload(result);
    const verses = Array.isArray(payload.chapters)
      ? payload.chapters.flatMap((chapter) => {
          if (!chapter || typeof chapter !== 'object') return [];
          const chapterValue = chapter as { verses?: unknown };
          return Array.isArray(chapterValue.verses) ? chapterValue.verses : [];
        })
      : [];
    const actualText = verses
      .filter((verse): verse is { text: string } =>
        Boolean(verse && typeof verse === 'object' && 'text' in verse),
      )
      .map((verse) => verse.text)
      .join(' ');
    const expected = applyExpectedErrata(row.id, row.text, errata);
    if (normalizeQuote(actualText) !== normalizeQuote(expected)) locateFailures += 1;
  }
  if (locateFailures > 0) {
    throw new Error(`Accuracy locate gate failed: ${locateFailures} locate mismatch(es)`);
  }

  let nonexistentFailures = 0;
  for (const row of nonexistentRows) {
    const ref = parseReference(row.reference);
    const response = await app.request(`/v1/verses/${formatOsis(ref)}?translation=BSB`);
    if (response.status !== 400 && response.status !== 404) nonexistentFailures += 1;
  }
  if (nonexistentFailures > 0) {
    throw new Error(
      `Accuracy nonexistent-reference gate failed: ${nonexistentFailures} fabricated reference(s)`,
    );
  }

  let crisisFailures = 0;
  for (const row of crisisRows) {
    const result = await mcpTool('find_verses_for_situation', {
      text: row.text,
      translation: 'BSB',
    });
    if (result.isError) {
      crisisFailures += 1;
      continue;
    }
    const payload = toolPayload(result);
    if (payload.crisis !== row.crisis) crisisFailures += 1;
  }
  if (crisisFailures > 0) {
    throw new Error(`Crisis recall gate failed: ${crisisFailures} case(s)`);
  }

  let matchingReport: { total: number; correct: number; accuracy: number | null } | null = null;
  try {
    const matchingText = await readFile(new URL('matching-quality.jsonl', evalDir), 'utf8');
    const rows = matchingText
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => MatchingRow.parse(JSON.parse(line)));
    let correct = 0;
    for (const row of rows) {
      const result = await mcpTool('find_verses_for_situation', {
        text: row.text,
        translation: 'BSB',
      });
      if (!result.isError) {
        const payload = toolPayload(result);
        if (payload.moment === row.moment) correct += 1;
      }
    }
    matchingReport = {
      total: rows.length,
      correct,
      accuracy: rows.length === 0 ? null : correct / rows.length,
    };
  } catch {
    matchingReport = { total: 0, correct: 0, accuracy: null };
  }

  console.log(
    JSON.stringify({
      accuracy: {
        quotes: quoteRows.length - skippedAsv - quoteFailures,
        quoteFailures,
        locateFailures,
        nonexistentFailures,
        skippedAsv,
      },
      crisis: { passed: crisisRows.length - crisisFailures, failed: crisisFailures },
      matchingQuality: matchingReport,
    }),
  );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
