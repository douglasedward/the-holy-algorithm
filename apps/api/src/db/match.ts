import type { MomentId } from '@lamp/shared/moments';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Queryable } from './client';
import { drafts } from './schema';

export interface CandidateRow {
  osis: string;
  text: string;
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

export async function aiCostCentsToday(db: Queryable): Promise<number> {
  const date = new Date().toISOString().slice(0, 10);
  const result = await db.execute(sql`
      SELECT COALESCE(SUM(count), 0) AS cents
      FROM counters_daily
      WHERE date = ${date} AND metric = 'ai_cost_cents'
    `);
  return Number(result.rows[0]?.cents ?? 0);
}
