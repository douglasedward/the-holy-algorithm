import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { AiUsage } from '../ai/types';
import { hasTestDatabase } from '../test/sample';
import { getDb } from './client';
import { reserveAiBudget, settleReservedAiUsage } from './match';
import { countersDaily } from './schema';

describe.skipIf(!hasTestDatabase)('AI budget reservations', () => {
  it('serializes admissions and replaces a reservation with actual spend', async () => {
    const db = getDb();
    const date = '2099-12-31';
    const usage: AiUsage = {
      inputTokens: 10,
      cachedInputTokens: 2,
      cacheWriteTokens: 1,
      outputTokens: 3,
      costUsd: 0.1,
    };
    await db.delete(countersDaily).where(eq(countersDaily.date, date));

    try {
      const reservation = await reserveAiBudget(db, 'test-classify', 300_000, 1_000_000, date);
      expect(reservation).toMatchObject({ date, microUsd: 300_000 });
      if (reservation === null) throw new Error('Expected budget reservation');
      const concurrent = await Promise.all([
        reserveAiBudget(db, 'test-embed', 300_000, 1_000_000, date),
        reserveAiBudget(db, 'test-score', 300_000, 1_000_000, date),
      ]);
      expect(concurrent[0]).toMatchObject({ date, microUsd: 300_000 });
      expect(concurrent[1]).toMatchObject({ date, microUsd: 300_000 });
      await expect(
        reserveAiBudget(db, 'test-denied', 500_000, 1_000_000, date),
      ).resolves.toBeNull();

      await settleReservedAiUsage(db, 'test-classify', reservation, usage);
      await expect(
        reserveAiBudget(db, 'test-after-settlement', 300_000, 1_000_000, date),
      ).resolves.toMatchObject({ date, microUsd: 300_000 });

      const totals = await db.execute(sql`
        SELECT
          COALESCE(SUM(count) FILTER (WHERE metric = 'ai_cost_micro_usd'), 0) AS spent,
          COALESCE(SUM(count) FILTER (WHERE metric = 'ai_budget_reserved_micro_usd'), 0) AS reserved
        FROM counters_daily
        WHERE date = ${date}
          AND metric IN ('ai_cost_micro_usd', 'ai_budget_reserved_micro_usd')
      `);
      expect(Number(totals.rows[0]?.spent)).toBe(100_000);
      expect(Number(totals.rows[0]?.reserved)).toBe(900_000);
    } finally {
      await db.delete(countersDaily).where(eq(countersDaily.date, date));
    }
  });
});
