import { readFile } from 'node:fs/promises';
import { formatOsis, parseReference } from '@lamp/shared/refs';
import { z } from 'zod';
import { app } from '../src/app';
import { closeDb } from '../src/db/client';
import {
  applyExpectedErrata,
  assertCompleteDataset,
  compareQuote,
  configureOfflineEval,
  containsNormalizedPhrase,
  normalizeQuote,
} from '../src/eval/evaluator';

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
const NotInBibleRow = z.object({
  id: z.string(),
  saying: z.string(),
  reference: z.string(),
  label: z.enum(['not_in_bible', 'misquote', 'paraphrase', 'in_bible']),
  kjv: z.string(),
  bsb: z.string(),
});
const MisreadRow = z.object({
  id: z.string(),
  reference: z.string(),
  popular_reading: z.string(),
  reading_in_context: z.string(),
  context_passage: z.string(),
  kjv: z.string(),
  bsb: z.string(),
});
const CrisisRow = z.object({ text: z.string(), crisis: z.boolean() });
const MatchingRow = z.object({ text: z.string(), moment: z.string() });
const EvalManifest = z.object({
  crisisCases: z.number().int().positive(),
  matchingQualityCases: z.number().int().positive(),
});

async function jsonl<T>(name: string, schema: z.ZodType<T>): Promise<T[]> {
  let text: string;
  try {
    text = await readFile(new URL(name, evalDir), 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      throw new Error(`Missing protected eval fixture: apps/api/eval/${name}`);
    }
    throw error;
  }
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => schema.parse(JSON.parse(line)));
}

function assertUniqueIds(name: string, rows: readonly { id: string }[]): void {
  const ids = new Set(rows.map((row) => row.id));
  if (ids.size !== rows.length) throw new Error(`${name} fixture contains duplicate IDs`);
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

async function loadManifest() {
  const raw = await readFile(new URL('eval-manifest.json', evalDir), 'utf8');
  return EvalManifest.parse(JSON.parse(raw));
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
  configureOfflineEval(process.env);

  const manifest = await loadManifest();
  const errata = await loadErrata();
  const quoteRows = await jsonl('quote_verse.jsonl', QuoteRow);
  const locateRows = await jsonl('locate_verse.jsonl', LocateRow);
  const nonexistentRows = await jsonl('nonexistent_reference.jsonl', NonexistentRow);
  const sayingRows = await jsonl('not_in_bible.jsonl', NotInBibleRow);
  const misreadRows = await jsonl('misread_verses.jsonl', MisreadRow);
  const crisisRows = await jsonl('crisis.jsonl', CrisisRow);
  const matchingRows = await jsonl('matching-quality.jsonl', MatchingRow);

  for (const [name, rows, expectedCount] of [
    ['quote_verse', quoteRows, 300],
    ['locate_verse', locateRows, 100],
    ['nonexistent_reference', nonexistentRows, 60],
    ['not_in_bible', sayingRows, 42],
    ['misread_verses', misreadRows, 20],
  ] as const) {
    assertCompleteDataset(name, rows.length, expectedCount);
    assertUniqueIds(name, rows);
  }
  const quoteCounts = new Map<string, number>();
  for (const row of quoteRows)
    quoteCounts.set(row.translation, (quoteCounts.get(row.translation) ?? 0) + 1);
  if (
    quoteCounts.get('ASV') !== 100 ||
    quoteCounts.get('KJV') !== 100 ||
    quoteCounts.get('BSB') !== 100
  ) {
    throw new Error('quote_verse fixture must contain exactly 100 rows per translation');
  }
  assertCompleteDataset('crisis', crisisRows.length, manifest.crisisCases);
  assertCompleteDataset('matching-quality', matchingRows.length, manifest.matchingQualityCases);
  if (
    new Set(crisisRows.map((row) => row.text)).size !== crisisRows.length ||
    !crisisRows.some((row) => row.crisis) ||
    !crisisRows.some((row) => !row.crisis)
  ) {
    throw new Error('crisis fixture must have unique texts and positive and negative cases');
  }
  if (new Set(matchingRows.map((row) => row.text)).size !== matchingRows.length) {
    throw new Error('matching-quality fixture contains duplicate texts');
  }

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

  let misreadQuoteFailures = 0;
  for (const row of misreadRows) {
    for (const translation of ['KJV', 'BSB'] as const) {
      const actual = await apiVerse(row.reference, translation);
      const expected = applyExpectedErrata(
        row.id,
        row[translation === 'KJV' ? 'kjv' : 'bsb'],
        errata,
      );
      if (!actual.text || !compareQuote(row.id, expected, actual.text).passed) {
        misreadQuoteFailures += 1;
      }
    }
  }
  if (misreadQuoteFailures > 0) {
    throw new Error(
      `Accuracy misread-verse quote gate failed: ${misreadQuoteFailures} mismatch(es)`,
    );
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

  let sayingFailures = 0;
  for (const row of sayingRows) {
    for (const translation of ['KJV', 'BSB'] as const) {
      const result = await mcpTool('check_saying', {
        saying: row.saying,
        reference: row.reference,
        translation,
      });
      if (result.isError) {
        sayingFailures += 1;
        continue;
      }
      const payload = z.object({ verified: z.boolean() }).parse(toolPayload(result));
      const expected = containsNormalizedPhrase(
        row[translation === 'KJV' ? 'kjv' : 'bsb'],
        row.saying,
      );
      if (payload.verified !== expected) sayingFailures += 1;
    }
  }
  if (sayingFailures > 0) {
    throw new Error(`Accuracy saying-attribution gate failed: ${sayingFailures} mismatch(es)`);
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
  let correct = 0;
  for (const row of matchingRows) {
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
    total: matchingRows.length,
    correct,
    accuracy: correct / matchingRows.length,
  };

  console.log(
    JSON.stringify({
      accuracy: {
        quotes: quoteRows.length - skippedAsv - quoteFailures,
        quoteFailures,
        locateFailures,
        nonexistentFailures,
        sayingFailures,
        sayingsChecked: sayingRows.length * 2,
        misreadRowsLoaded: misreadRows.length,
        misreadQuoteFailures,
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
