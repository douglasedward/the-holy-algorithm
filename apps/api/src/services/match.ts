import { containsCrisisKeyword } from '@lamp/shared';
import type { MomentId } from '@lamp/shared/moments';
import { findMomentByKeywords, MOMENT_LIST_SIZE } from '@lamp/shared/moments';
import { formatReference, parseOsis } from '@lamp/shared/refs';
import type { MatchResponse, Translation } from '@lamp/shared/schemas';
import type { AiAdapter } from '../ai/types';
import type { Db } from '../db/client';
import { aiCostCentsToday, findCuratedMoment, searchCandidates } from '../db/match';

export function matchReferences(
  rows: { osis: string }[],
  translation: Translation,
): MatchResponse['references'] {
  return rows.map((row) => ({
    osis: row.osis,
    reference: formatReference(parseOsis(row.osis)),
    translation,
  }));
}

async function budgetReached(db: Db): Promise<boolean> {
  const limit = Number(process.env.AI_DAILY_BUDGET_USD ?? '10');
  if (!Number.isFinite(limit) || limit <= 0) return false;
  const cents = await aiCostCentsToday(db);
  return cents >= limit * 100;
}

export async function matchSituation(
  db: Db,
  adapter: AiAdapter,
  input: { text: string; translation: Translation },
): Promise<MatchResponse> {
  const keywordCrisis = containsCrisisKeyword(input.text);
  let crisis = keywordCrisis;

  let moderationCrisis = false;
  if (!keywordCrisis) {
    try {
      const moderated = await adapter.moderate(input.text);
      moderationCrisis = moderated.crisis;
    } catch {
      moderationCrisis = false;
    }
  }
  crisis ||= moderationCrisis;

  if (crisis) {
    return {
      status: 'ok',
      crisis: true,
      moment: 'grieving',
      references: matchReferences([{ osis: 'PSA.34.18' }], input.translation),
    };
  }

  if (await budgetReached(db)) {
    const moment = findMomentByKeywords(input.text);
    if (!moment) return { status: 'no_match', crisis: false, references: [] };
    const curated = await findCuratedMoment(db, moment);
    return {
      status: curated.length ? 'ok' : 'no_match',
      crisis: false,
      moment,
      references: matchReferences(curated.slice(0, MOMENT_LIST_SIZE), input.translation),
    };
  }

  let moment: MomentId | null = null;
  try {
    const classified = await adapter.classify(input.text);
    moment = classified.moment;
  } catch {
    moment = null;
  }

  if (!moment) {
    try {
      const embedded = await adapter.embed(input.text);
      const candidates = await searchCandidates(db, embedded.embedding);
      if (!candidates.length) return { status: 'no_match', crisis: false, references: [] };
      const scored = await adapter.score(input.text, candidates);
      const ranked = scored
        .filter((s) => s.score >= 0.7)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map((s) => candidates.find((c) => c.osis === s.osis))
        .filter((row): row is (typeof candidates)[number] => Boolean(row));
      return {
        status: ranked.length ? 'ok' : 'no_match',
        crisis: false,
        references: matchReferences(ranked, input.translation),
      };
    } catch {
      return { status: 'no_match', crisis: false, references: [] };
    }
  }

  const curated = await findCuratedMoment(db, moment);
  let extras: typeof curated = [];
  try {
    const embedded = await adapter.embed(input.text);
    const candidates = await searchCandidates(db, embedded.embedding);
    const scored = await adapter.score(input.text, candidates);
    const curatedIds = new Set(curated.map((row) => row.osis));
    extras = scored
      .filter((s) => s.score >= 0.7 && !curatedIds.has(s.osis))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((s) => candidates.find((c) => c.osis === s.osis))
      .filter((row): row is (typeof candidates)[number] => Boolean(row));
  } catch {
    // Search or scoring failure deliberately falls back to the reviewed list.
  }

  const merged = curated.length
    ? [curated[0], ...extras, ...curated.slice(1)].filter((row): row is { osis: string } =>
        Boolean(row),
      )
    : extras;
  return {
    status: merged.length ? 'ok' : 'no_match',
    crisis: false,
    moment,
    references: matchReferences(merged.slice(0, MOMENT_LIST_SIZE), input.translation),
  };
}
