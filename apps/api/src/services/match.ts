import { containsCrisisKeyword } from '@lamp/shared';
import type { MomentId } from '@lamp/shared/moments';
import { findMomentByKeywords, MOMENT_LIST_SIZE } from '@lamp/shared/moments';
import { formatReference, parseOsis } from '@lamp/shared/refs';
import type { MatchResponse, Translation } from '@lamp/shared/schemas';
import {
  AI_PROMPT_VERSIONS,
  AI_STEP_MODELS,
  estimateAiCallReservationMicroUsd,
} from '../ai/openai';
import type { AiAdapter, AiCandidate, AiUsage } from '../ai/types';
import { AiIncompleteResponseError, AiResponseError } from '../ai/types';
import type { Db } from '../db/client';
import type { AiBudgetReservation } from '../db/match';
import {
  findCuratedMoment,
  recordAiUsage,
  reserveAiBudget,
  searchCandidates,
  settleReservedAiUsage,
} from '../db/match';
import { log } from '../lib/log';

const DAILY_BUDGET_DEFAULT_USD = 10;
const USD_MICRO = 1_000_000;
const FIT_SCORE_THRESHOLD = 0.7;
const MAX_EXTRAS = 3;

type AiStep = keyof typeof AI_PROMPT_VERSIONS;

class PaidCallBlocked extends Error {}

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

export function dailyBudgetMicroUsd(value = process.env.AI_DAILY_BUDGET_USD): number | null {
  if (value === undefined) return DAILY_BUDGET_DEFAULT_USD * USD_MICRO;
  if (value.trim() === '') return null;
  const usd = Number(value);
  if (!Number.isFinite(usd) || usd < 0) return null;
  return Math.ceil(usd * USD_MICRO);
}

export function selectScoredCandidates(
  scores: { osis: string; score: number }[],
  candidates: AiCandidate[],
  excluded: ReadonlySet<string> = new Set(),
  limit = MAX_EXTRAS,
): AiCandidate[] {
  const candidatesById = new Map(candidates.map((candidate) => [candidate.osis, candidate]));
  const bestScores = new Map<string, number>();
  for (const { osis, score } of scores) {
    if (
      score < FIT_SCORE_THRESHOLD ||
      excluded.has(osis) ||
      !candidatesById.has(osis) ||
      score <= (bestScores.get(osis) ?? Number.NEGATIVE_INFINITY)
    ) {
      continue;
    }
    bestScores.set(osis, score);
  }
  return [...bestScores]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([osis]) => candidatesById.get(osis))
    .filter((candidate): candidate is AiCandidate => candidate !== undefined);
}

export function mergeCuratedAndExtras(
  curated: { osis: string }[],
  extras: { osis: string }[],
): { osis: string }[] {
  if (curated.length === 0) return extras;
  const curatedIds = new Set(curated.map((row) => row.osis));
  const first = curated[0];
  if (!first) return curated;
  return [first, ...extras.filter((row) => !curatedIds.has(row.osis)), ...curated.slice(1)];
}

async function callAi<T extends { usage: AiUsage }>(
  db: Db,
  adapter: AiAdapter,
  step: AiStep,
  reservationMicroUsd: number | null,
  operation: () => Promise<T>,
): Promise<T> {
  const model = adapter.name === 'openai' ? AI_STEP_MODELS[step] : adapter.name;
  const promptVersion = AI_PROMPT_VERSIONS[step];
  let reservation: AiBudgetReservation | null = null;
  if (step !== 'moderate') {
    if (reservationMicroUsd === null) throw new Error('Paid AI calls require a budget reservation');
    const limit = dailyBudgetMicroUsd();
    if (limit === null) {
      log({ level: 'error', msg: 'AI budget invalid; using keyword fallback' });
      throw new PaidCallBlocked();
    }
    try {
      reservation = await reserveAiBudget(db, step, reservationMicroUsd, limit);
    } catch (error) {
      log({
        level: 'error',
        msg: 'AI budget reservation unavailable; using keyword fallback',
        error: error instanceof Error ? error.name : 'UnknownError',
      });
      throw new PaidCallBlocked();
    }
    if (reservation === null) {
      log({ level: 'warn', msg: 'AI daily budget reached; using keyword fallback' });
      throw new PaidCallBlocked();
    }
    if (
      reservation.limitMicroUsd &&
      reservation.limitMicroUsd > 0 &&
      (reservation.spentMicroUsd ?? 0) + (reservation.reservedMicroUsd ?? reservation.microUsd) >=
        reservation.limitMicroUsd * 0.8
    ) {
      log({
        level: 'warn',
        msg: 'AI daily budget at 80 percent',
        step,
        spentMicroUsd: reservation.spentMicroUsd ?? 0,
        reservedMicroUsd: reservation.reservedMicroUsd ?? reservation.microUsd,
        limitMicroUsd: reservation.limitMicroUsd,
      });
    }
  }
  let response: T;
  try {
    response = await operation();
  } catch (error) {
    const failedUsage = error instanceof AiResponseError ? error.usage : undefined;
    if (failedUsage && reservation !== null) {
      try {
        await settleReservedAiUsage(db, step, reservation, failedUsage);
      } catch (usageError) {
        log({
          level: 'error',
          msg: 'Failed AI response usage persistence failed; reservation retained',
          step,
          model,
          promptVersion,
          error: usageError instanceof Error ? usageError.name : 'UnknownError',
        });
      }
    } else if (step !== 'moderate') {
      log({
        level: 'error',
        msg: 'AI usage unavailable; reservation retained',
        step,
        model,
        promptVersion,
      });
    }
    log({
      level: 'warn',
      msg: 'AI call failed',
      step,
      model,
      promptVersion,
      error: error instanceof Error ? error.name : 'UnknownError',
      ...(error instanceof AiIncompleteResponseError && {
        incompleteReason: error.reason,
      }),
      ...(failedUsage && {
        inputTokens: failedUsage.inputTokens,
        cachedInputTokens: failedUsage.cachedInputTokens,
        cacheWriteTokens: failedUsage.cacheWriteTokens,
        outputTokens: failedUsage.outputTokens,
        costUsd: failedUsage.costUsd,
      }),
    });
    throw error;
  }

  const { usage } = response;
  log({
    level: 'info',
    msg: 'AI call',
    step,
    model,
    promptVersion,
    inputTokens: usage.inputTokens,
    cachedInputTokens: usage.cachedInputTokens,
    cacheWriteTokens: usage.cacheWriteTokens,
    outputTokens: usage.outputTokens,
    costUsd: usage.costUsd,
  });
  try {
    if (reservation === null) await recordAiUsage(db, step, usage);
    else await settleReservedAiUsage(db, step, reservation, usage);
  } catch (error) {
    log({
      level: 'error',
      msg:
        reservation === null
          ? 'AI usage persistence failed'
          : 'AI usage persistence failed; reservation retained',
      step,
      model,
      promptVersion,
      error: error instanceof Error ? error.name : 'UnknownError',
    });
    if (reservation !== null) throw error;
  }
  return response;
}

function noMatch(crisis: boolean): MatchResponse {
  return { status: 'no_match', crisis, references: [] };
}

async function keywordFallback(
  db: Db,
  input: { text: string; translation: Translation },
): Promise<MatchResponse> {
  const moment = findMomentByKeywords(input.text);
  if (!moment) return noMatch(false);
  try {
    const curated = await findCuratedMoment(db, moment);
    return {
      status: curated.length ? 'ok' : 'no_match',
      crisis: false,
      moment,
      references: matchReferences(curated.slice(0, MOMENT_LIST_SIZE), input.translation),
    };
  } catch (error) {
    log({
      level: 'warn',
      msg: 'keyword fallback unavailable',
      error: error instanceof Error ? error.name : 'UnknownError',
    });
    return noMatch(false);
  }
}

async function scoredCandidates(
  db: Db,
  adapter: AiAdapter,
  text: string,
  excluded: ReadonlySet<string> = new Set(),
): Promise<AiCandidate[]> {
  const embedded = await callAi(
    db,
    adapter,
    'embed',
    estimateAiCallReservationMicroUsd('embed', text),
    () => adapter.embed(text),
  );
  const candidates = await searchCandidates(db, embedded.embedding);
  if (candidates.length === 0) return [];
  const scored = await callAi(
    db,
    adapter,
    'score',
    estimateAiCallReservationMicroUsd('score', text, candidates),
    () => adapter.score(text, candidates),
  );
  return selectScoredCandidates(scored.scores, candidates, excluded);
}

export async function matchSituation(
  db: Db,
  adapter: AiAdapter,
  input: { text: string; translation: Translation },
): Promise<MatchResponse> {
  const keywordCrisis = containsCrisisKeyword(input.text);
  let crisis = keywordCrisis;

  if (!keywordCrisis) {
    try {
      const moderated = await callAi(db, adapter, 'moderate', null, () =>
        adapter.moderate(input.text),
      );
      crisis ||= moderated.crisis;
    } catch {
      // Moderation is a secondary check; the shared keyword result remains authoritative.
    }
  }

  if (crisis) {
    return {
      status: 'ok',
      crisis: true,
      moment: 'grieving',
      references: matchReferences([{ osis: 'PSA.34.18' }], input.translation),
    };
  }

  let moment: MomentId | null;
  try {
    const classified = await callAi(
      db,
      adapter,
      'classify',
      estimateAiCallReservationMicroUsd('classify', input.text),
      () => adapter.classify(input.text),
    );
    moment = classified.moment;
  } catch (error) {
    if (error instanceof PaidCallBlocked) return keywordFallback(db, input);
    return noMatch(false);
  }

  if (!moment) {
    try {
      const candidates = await scoredCandidates(db, adapter, input.text);
      return {
        status: candidates.length ? 'ok' : 'no_match',
        crisis: false,
        references: matchReferences(candidates, input.translation),
      };
    } catch (error) {
      if (error instanceof PaidCallBlocked) return keywordFallback(db, input);
      log({
        level: 'warn',
        msg: 'search-only matching unavailable',
        error: error instanceof Error ? error.name : 'UnknownError',
      });
      return noMatch(false);
    }
  }

  let curated: { osis: string }[];
  try {
    curated = (await findCuratedMoment(db, moment)).slice(0, MOMENT_LIST_SIZE);
  } catch (error) {
    log({
      level: 'warn',
      msg: 'curated moment unavailable',
      error: error instanceof Error ? error.name : 'UnknownError',
    });
    return noMatch(false);
  }
  let extras: AiCandidate[] = [];
  try {
    const scored = await scoredCandidates(
      db,
      adapter,
      input.text,
      new Set(curated.map((row) => row.osis)),
    );
    extras = scored;
  } catch (error) {
    if (error instanceof PaidCallBlocked) return keywordFallback(db, input);
    log({
      level: 'warn',
      msg: 'search extras unavailable; using curated moment',
      error: error instanceof Error ? error.name : 'UnknownError',
    });
  }

  const merged = mergeCuratedAndExtras(curated, extras);
  let references: MatchResponse['references'];
  try {
    references = matchReferences(merged, input.translation);
  } catch (error) {
    log({
      level: 'error',
      msg: 'curated moment contains an invalid reference',
      error: error instanceof Error ? error.name : 'UnknownError',
    });
    return noMatch(false);
  }
  return {
    status: merged.length ? 'ok' : 'no_match',
    crisis: false,
    moment,
    references,
  };
}
