import { containsCrisisKeyword } from '@lamp/shared';
import { MomentId } from '@lamp/shared/moments';
import {
  formatOsis,
  formatReference,
  parseOsis,
  parseReference,
  type Ref,
  RefError,
} from '@lamp/shared/refs';
import { Translation } from '@lamp/shared/schemas';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { FakeAiAdapter } from '../ai/fake';
import { OpenAiAdapter } from '../ai/openai';
import { getDb } from '../db/client';
import { ApiError } from '../lib/errors';
import { checkMatchRateLimit } from '../lib/match-rate-limit';
import { matchSituation } from '../services/match';
import { getMoment } from '../services/packs/read';
import { getPassage } from '../services/passages';
import { getVerse } from '../services/verses';

const MCP_VERSE_LIMIT = 100;
const translationSchema = z.enum(Translation.options).optional().default('BSB');

function toolPayload(payload: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
    structuredContent: payload as Record<string, unknown>,
  };
}

export function toolError(error: unknown) {
  const code =
    error instanceof ApiError
      ? error.code
      : error instanceof RefError
        ? 'invalid_reference'
        : 'internal';
  const message =
    error instanceof ApiError || error instanceof RefError
      ? error.message
      : 'The MCP tool could not complete the request';
  return {
    isError: true,
    content: [{ type: 'text' as const, text: JSON.stringify({ error: { code, message } }) }],
  };
}

async function enrichReference(osis: string, translation: z.infer<typeof Translation>) {
  const ref = parseOsis(osis);
  if (
    ref.start.verse !== null &&
    ref.start.chapter === ref.end.chapter &&
    ref.start.verse === ref.end.verse
  ) {
    return [await getVerse(getDb(), ref, translation)];
  }
  const passage = await getPassage(getDb(), ref, translation);
  return passage.chapters.flatMap((chapter) =>
    chapter.verses.map((verse) =>
      'text' in verse
        ? {
            osis: verse.osis,
            reference: formatReference(parseOsis(verse.osis)),
            translation,
            text: verse.text,
          }
        : {
            osis: verse.osis,
            reference: formatReference(parseOsis(verse.osis)),
            translation,
            omitted: true,
          },
    ),
  );
}

async function passagePayload(osis: string, translation: z.infer<typeof Translation>) {
  const ref = parseOsis(osis);
  const passage = await getPassage(getDb(), ref, translation);
  let returned = 0;
  const chapters = passage.chapters
    .map((chapter) => {
      const remaining = MCP_VERSE_LIMIT - returned;
      if (remaining <= 0) return null;
      const verses = chapter.verses.slice(0, remaining);
      returned += verses.length;
      return { ...chapter, verses };
    })
    .filter((chapter): chapter is NonNullable<typeof chapter> => chapter !== null);
  const total = passage.chapters.reduce((sum, chapter) => sum + chapter.verses.length, 0);
  const truncated = returned < total;
  return { ...passage, chapters, truncated, returnedVerses: returned };
}

function resolveReference(input: string): Ref {
  try {
    return parseOsis(input);
  } catch {
    return parseReference(input);
  }
}

export function normalizeSaying(text: string): string {
  return text
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function findSayingMatch(
  verses: readonly { osis: string; text: string }[],
  saying: string,
): { osis: string; text: string } | undefined {
  const normalizedSaying = normalizeSaying(saying);
  if (normalizedSaying === '') return undefined;

  const bounded = verses.slice(0, MCP_VERSE_LIMIT);
  for (let length = 1; length <= bounded.length; length += 1) {
    for (let start = 0; start <= bounded.length - length; start += 1) {
      const end = start + length - 1;
      const window = bounded.slice(start, end + 1);
      const originalTexts = window.map((verse) => verse.text);
      const normalizedPassage = normalizeSaying(originalTexts.join(' '));
      const verse = window.at(-1);
      if (!verse) continue;
      if (` ${normalizedPassage} `.includes(` ${normalizedSaying} `)) {
        const startRef = parseOsis(window[0]?.osis ?? verse.osis);
        const endRef = parseOsis(verse.osis);
        const osis =
          length === 1
            ? verse.osis
            : formatOsis({
                book: startRef.book,
                start: startRef.start,
                end: endRef.end,
              });
        return {
          osis,
          text: originalTexts.join(' '),
        };
      }
    }
  }
  return undefined;
}

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: 'Lamp',
    version: '1.0.0',
  });

  server.registerTool(
    'find_verses_for_moment',
    {
      title: 'Find verses for a moment',
      description: "Returns Lamp's reviewed 12-verse list for one of its 10 moments.",
      inputSchema: {
        moment: z.enum(MomentId.options).describe('Lamp moment ID'),
        translation: translationSchema,
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ moment, translation }) => {
      try {
        const result = await getMoment(getDb(), moment);
        const verses: unknown[] = [];
        let truncated = false;
        for (const verse of result.verses) {
          const enriched = await enrichReference(verse.osis, translation);
          const remaining = MCP_VERSE_LIMIT - verses.length;
          if (enriched.length > remaining) truncated = true;
          verses.push(...enriched.slice(0, remaining));
          if (verses.length >= MCP_VERSE_LIMIT) {
            truncated ||= result.verses.at(-1)?.osis !== verse.osis;
            break;
          }
        }
        return toolPayload({
          packVersion: result.packVersion,
          moment: result.id,
          label: result.label,
          translation,
          verses,
          truncated,
        });
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    'find_verses_for_situation',
    {
      title: 'Find verses for a situation',
      description:
        'Uses Lamp matching to find verses for free-text situations, with crisis-first handling.',
      inputSchema: {
        text: z.string().trim().min(1).max(500),
        translation: translationSchema,
        region: z.string().trim().min(2).max(8).optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ text, translation, region }) => {
      try {
        if (!containsCrisisKeyword(text)) checkMatchRateLimit('server');
        const adapter = process.env.OPENAI_API_KEY ? new OpenAiAdapter() : new FakeAiAdapter();
        const result = await matchSituation(getDb(), adapter, { text, translation });
        const verses: unknown[] = [];
        let truncated = false;
        for (const reference of result.references) {
          try {
            const enriched = await enrichReference(reference.osis, translation);
            const remaining = MCP_VERSE_LIMIT - verses.length;
            if (enriched.length > remaining) truncated = true;
            verses.push(...enriched.slice(0, remaining));
            if (verses.length >= MCP_VERSE_LIMIT) {
              truncated ||= result.references.at(-1)?.osis !== reference.osis;
              break;
            }
          } catch {
            // Preserve the crisis/match decision even if one text lookup fails.
          }
        }
        return toolPayload({ ...result, region, verses, truncated });
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    'get_passage',
    {
      title: 'Get a Bible passage',
      description: 'Returns exact Bible text for an OSIS reference.',
      inputSchema: {
        osis: z.string().describe('Canonical OSIS ID, for example PHP.4.6-PHP.4.7'),
        translation: translationSchema,
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ osis, translation }) => {
      try {
        return toolPayload(await passagePayload(osis, translation));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    'lookup_reference',
    {
      title: 'Lookup a Bible reference',
      description: 'Parses a human reference or OSIS ID and returns its exact text.',
      inputSchema: {
        reference: z.string().trim().min(1).describe('For example Philippians 4:6-7 or PHP.4.6'),
        translation: translationSchema,
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ reference, translation }) => {
      try {
        const ref = resolveReference(reference);
        const osis = formatOsis(ref);
        return toolPayload(await passagePayload(osis, translation));
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    'check_saying',
    {
      title: 'Check an attributed Bible saying',
      description: 'Checks a saying against the exact text of a supplied Bible reference.',
      inputSchema: {
        saying: z.string().trim().min(1).max(500),
        reference: z.string().optional(),
        osis: z.string().optional(),
        translation: translationSchema,
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ saying, reference, osis, translation }) => {
      try {
        const supplied = osis ?? reference;
        if (!supplied) {
          return toolPayload({
            verified: false,
            status: 'reference_required',
            saying,
            translation,
            message: 'Supply an OSIS ID or human Bible reference to check the saying.',
          });
        }
        const ref = resolveReference(supplied);
        const passage = await getPassage(getDb(), ref, translation);
        const verses = passage.chapters
          .flatMap((chapter) =>
            chapter.verses
              .filter((verse): verse is { osis: string; text: string } => 'text' in verse)
              .map((verse) => ({ osis: verse.osis, text: verse.text })),
          )
          .slice(0, MCP_VERSE_LIMIT);
        const matched = findSayingMatch(verses, saying);
        return toolPayload({
          verified: matched !== undefined,
          status: matched ? 'exact_match' : 'not_found',
          saying,
          translation,
          reference: passage.reference,
          ...(matched ? matched : {}),
          checkedOsis: formatOsis(ref),
        });
      } catch (error) {
        return toolError(error);
      }
    },
  );

  return server;
}
