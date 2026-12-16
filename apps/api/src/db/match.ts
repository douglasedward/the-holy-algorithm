import type { MomentId } from '@lamp/shared/moments';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { AiUsage } from '../ai/types';
import type { Db, Queryable } from './client';
import { countersDaily, drafts } from './schema';

const AI_BUDGET_LOCK_ID = 1_280_398_672;

export interface CandidateRow {
  osis: string;
  text: string;
}

export interface AiBudgetReservation {
  date: string;
  microUsd: number;
  spentMicroUsd?: number;
  reservedMicroUsd?: number;
  limitMicroUsd?: number;
}

export interface AiCostDashboardRow {
  calls: number;
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  costMicroUsd: number;
  reservedMicroUsd: number;
}

export async function getAiCostDashboard(db: Db, day: string): Promise<AiCostDashboardRow> {
  const result = await db.execute(sql`
    SELECT
      COALESCE(SUM(count) FILTER (WHERE metric = 'ai_calls'), 0)::double precision AS calls,
      COALESCE(SUM(count) FILTER (WHERE metric = 'ai_input_tokens'), 0)::double precision AS input_tokens,
      COALESCE(SUM(count) FILTER (WHERE metric = 'ai_cached_input_tokens'), 0)::double precision AS cached_input_tokens,
      COALESCE(SUM(count) FILTER (WHERE metric = 'ai_cache_write_tokens'), 0)::double precision AS cache_write_tokens,
      COALESCE(SUM(count) FILTER (WHERE metric = 'ai_output_tokens'), 0)::double precision AS output_tokens,
      COALESCE(SUM(count) FILTER (WHERE metric = 'ai_cost_micro_usd'), 0)::double precision AS cost_micro_usd,
      COALESCE(SUM(count) FILTER (WHERE metric = 'ai_budget_reserved_micro_usd'), 0)::double precision AS reserved_micro_usd
    FROM counters_daily
    WHERE date = ${day}
  `);
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return {
    calls: Number(row?.calls ?? 0),
    inputTokens: Number(row?.input_tokens ?? 0),
    cachedInputTokens: Number(row?.cached_input_tokens ?? 0),
    cacheWriteTokens: Number(row?.cache_write_tokens ?? 0),
    outputTokens: Number(row?.output_tokens ?? 0),
    costMicroUsd: Number(row?.cost_micro_usd ?? 0),
    reservedMicroUsd: Number(row?.reserved_micro_usd ?? 0),
  };
}

export async function findCuratedMoment(
  db: Queryable,
  moment: MomentId,
): Promise<{ osis: string }[]> {
  return db
    .select({ osis: drafts.osis })
    .from(drafts)
    .where(
      and(
        eq(drafts.kind, 'moment_verse'),
        eq(drafts.groupKey, moment),
        eq(drafts.status, 'approved'),
      ),
    )
    .orderBy(asc(drafts.position));
}

export async function searchCandidates(
  db: Queryable,
  embedding: number[],
  limit = 30,
): Promise<CandidateRow[]> {
  const vector = `[${embedding.join(',')}]`;
  return db
    .execute(sql`
    SELECT e.osis, v.text
    FROM verse_embeddings e
    JOIN verses v ON v.translation_id = 'BSB' AND v.osis = e.osis
    WHERE v.omitted = false
      AND e.model = 'text-embedding-3-small'
    ORDER BY e.embedding <=> ${vector}::vector
    LIMIT ${limit}
  `)
    .then((result) =>
      result.rows.map((row) => ({
        osis: String(row.osis),
        text: String(row.text),
      })),
    );
}

export async function reserveAiBudget(
  db: Db,
  step: string,
  reservationMicroUsd: number,
  limitMicroUsd: number,
  requestedDate?: string,
): Promise<AiBudgetReservation | null> {
  if (!Number.isSafeInteger(reservationMicroUsd) || reservationMicroUsd <= 0) {
    throw new Error('AI budget reservation must be a positive integer');
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${AI_BUDGET_LOCK_ID}, 1)`);
    const date = requestedDate ?? utcDate();
    const result = await tx.execute(sql`
        SELECT
          COALESCE(SUM(count) FILTER (WHERE metric = 'ai_cost_micro_usd'), 0) AS spent,
          COALESCE(SUM(count) FILTER (WHERE metric = 'ai_budget_reserved_micro_usd'), 0) AS reserved
        FROM counters_daily
        WHERE date = ${date}
          AND metric IN ('ai_cost_micro_usd', 'ai_budget_reserved_micro_usd')
      `);
    const row = result.rows[0];
    const available = limitMicroUsd - Number(row?.spent ?? 0) - Number(row?.reserved ?? 0);
    if (available < reservationMicroUsd) return null;

    await tx
      .insert(countersDaily)
      .values({
        date,
        metric: 'ai_budget_reserved_micro_usd',
        key: step,
        count: reservationMicroUsd,
      })
      .onConflictDoUpdate({
        target: [countersDaily.date, countersDaily.metric, countersDaily.key],
        set: { count: sql`${countersDaily.count} + excluded.count` },
      });
    const spent = Number(row?.spent ?? 0);
    const reserved = Number(row?.reserved ?? 0);
    return {
      date,
      microUsd: reservationMicroUsd,
      spentMicroUsd: spent,
      reservedMicroUsd: reserved + reservationMicroUsd,
      limitMicroUsd,
    };
  });
}

async function incrementAiUsage(
  db: Queryable,
  step: string,
  usage: AiUsage,
  date: string,
): Promise<void> {
  const costMicroUsd = Math.ceil(usage.costUsd * 1_000_000);
  const counters = [
    { metric: 'ai_calls', count: 1 },
    { metric: 'ai_input_tokens', count: usage.inputTokens },
    { metric: 'ai_cached_input_tokens', count: usage.cachedInputTokens },
    { metric: 'ai_cache_write_tokens', count: usage.cacheWriteTokens },
    { metric: 'ai_output_tokens', count: usage.outputTokens },
    { metric: 'ai_cost_micro_usd', count: costMicroUsd },
  ].filter((counter) => counter.count > 0);

  for (const counter of counters) {
    await db
      .insert(countersDaily)
      .values({ date, metric: counter.metric, key: step, count: counter.count })
      .onConflictDoUpdate({
        target: [countersDaily.date, countersDaily.metric, countersDaily.key],
        set: { count: sql`${countersDaily.count} + excluded.count` },
      });
  }
}

export async function recordAiUsage(db: Db, step: string, usage: AiUsage): Promise<void> {
  const date = utcDate();
  await db.transaction((tx) => incrementAiUsage(tx, step, usage, date));
}

export async function settleReservedAiUsage(
  db: Db,
  step: string,
  reservation: AiBudgetReservation,
  usage: AiUsage,
): Promise<void> {
  const { date, microUsd } = reservation;
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${AI_BUDGET_LOCK_ID}, 1)`);
    const reservation = await tx
      .update(countersDaily)
      .set({ count: sql`${countersDaily.count} - ${microUsd}` })
      .where(
        and(
          eq(countersDaily.date, date),
          eq(countersDaily.metric, 'ai_budget_reserved_micro_usd'),
          eq(countersDaily.key, step),
        ),
      )
      .returning({ count: countersDaily.count });
    if (reservation.length === 0) {
      throw new Error('AI budget reservation is missing');
    }
    await incrementAiUsage(tx, step, usage, date);
  });
}

function utcDate(): string {
  return new Date().toISOString().slice(0, 10);
}
