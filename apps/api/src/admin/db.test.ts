import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { getDb } from '../db/client';
import { drafts } from '../db/schema';
import { hasTestDatabase } from '../test/sample';
import { listDrafts, reviewBulk, reviewDraft, rollbackPack } from './db';

class Rollback extends Error {}

async function rolledBack(test: (tx: ReturnType<typeof getDb>) => Promise<void>): Promise<void> {
  try {
    await getDb().transaction(async (tx) => {
      await test(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

describe.skipIf(!hasTestDatabase)('admin database actions', () => {
  it('approves and rejects drafts and records audit events', async () => {
    await rolledBack(async (tx) => {
      await tx.insert(drafts).values([
        {
          kind: 'moment_verse',
          groupKey: 'test-a',
          itemKey: 'PSA.23.1',
          position: 11,
          osis: 'PSA.23.1',
          source: 'test',
          rationale: 'Test approved draft',
          status: 'draft',
          model: 'test',
          promptVersion: 'test',
          runId: 'test',
        },
        {
          kind: 'moment_verse',
          groupKey: 'test-b',
          itemKey: 'PSA.23.2',
          position: 12,
          osis: 'PSA.23.2',
          source: 'test',
          rationale: 'Test rejected draft',
          status: 'draft',
          model: 'test',
          promptVersion: 'test',
          runId: 'test',
        },
      ]);
      const before = await tx
        .select({ id: drafts.id })
        .from(drafts)
        .where(sql`${drafts.status} = 'draft' AND ${drafts.runId} = 'test'`)
        .limit(2);
      expect(before).toHaveLength(2);

      await reviewDraft(tx, before[0]?.id ?? 0, 'approve');
      await reviewBulk(
        tx,
        before.slice(1).map((row) => row.id),
        'reject',
      );

      const audit = await tx.execute(
        sql`SELECT action, target_kind FROM admin_audit_log ORDER BY id DESC LIMIT 2`,
      );
      expect(audit.rows.map((row) => row.action)).toEqual(['reject', 'approve']);
    });
  });

  it('rolls the current manifest pointer back and audits it', async () => {
    await rolledBack(async (tx) => {
      await rollbackPack(tx, 1);
      const [current] = await tx
        .execute<{ version: number }>(sql`SELECT version FROM pack_versions WHERE current = true`)
        .then((result) => result.rows);
      expect(current?.version).toBe(1);
      const [audit] = await tx
        .execute<{ action: string; target_id: string }>(
          sql`SELECT action, target_id FROM admin_audit_log ORDER BY id DESC LIMIT 1`,
        )
        .then((result) => result.rows);
      expect(audit).toEqual({ action: 'rollback', target_id: '1' });
    });
  });

  it('lists only the requested draft status', async () => {
    await rolledBack(async (tx) => {
      const rows = await listDrafts(tx, 'moment_verse', 'draft');
      expect(rows.every((row) => row.kind === 'moment_verse' && row.status === 'draft')).toBe(true);
    });
  });
});
