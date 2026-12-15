import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { hasTestDatabase } from '../test/sample';
import { editDraft, listDrafts, reviewBulk, reviewDraft, rollbackPack } from './admin';
import { getDb } from './client';
import { drafts } from './schema';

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
  it('keeps invalid note and context payloads editable instead of approving them', async () => {
    await rolledBack(async (tx) => {
      const rows = await tx
        .insert(drafts)
        .values([
          {
            kind: 'note',
            groupKey: 'PHP.4.6',
            itemKey: 'PHP.4.6',
            position: 1,
            osis: 'PHP.4.6',
            source: 'test',
            rationale: 'Test note',
            status: 'draft',
            model: 'test',
            promptVersion: 'test',
            runId: 'invalid-payload-test',
            payload: {},
          },
          {
            kind: 'context',
            groupKey: 'PHP.4.7',
            itemKey: 'PHP.4.7',
            position: 1,
            osis: 'PHP.4.7',
            source: 'test',
            rationale: 'Test context',
            status: 'draft',
            model: 'test',
            promptVersion: 'test',
            runId: 'invalid-payload-test',
            payload: { about: 'Context without related verses.' },
          },
        ])
        .returning({ id: drafts.id });
      const noteId = rows[0]?.id ?? 0;
      const contextId = rows[1]?.id ?? 0;

      await expect(
        editDraft(tx, noteId, 'PHP.4.6', 'Test note', { note: 'x'.repeat(501) }),
      ).rejects.toThrow('Draft payload is invalid');
      await expect(reviewDraft(tx, noteId, 'approve')).rejects.toThrow('Draft payload is invalid');
      await expect(reviewDraft(tx, contextId, 'approve')).rejects.toThrow(
        'Draft payload is invalid',
      );
      await expect(reviewBulk(tx, [noteId, contextId], 'approve')).rejects.toThrow(
        'A selected draft payload is invalid',
      );

      await editDraft(tx, noteId, 'PHP.4.6', 'Test note', { note: 'A valid note.' });
      await reviewDraft(tx, noteId, 'approve');
      const statuses = await tx
        .select({ id: drafts.id, status: drafts.status })
        .from(drafts)
        .where(sql`${drafts.id} IN (${noteId}, ${contextId})`)
        .orderBy(drafts.id);
      expect(statuses).toEqual([
        { id: noteId, status: 'approved' },
        { id: contextId, status: 'draft' },
      ]);
    });
  });

  it('updates OSIS-dependent keys for edited draft kinds', async () => {
    await rolledBack(async (tx) => {
      const rows = await tx
        .insert(drafts)
        .values([
          {
            kind: 'moment_verse',
            groupKey: 'test-edit',
            itemKey: 'PSA.3.1',
            position: 1,
            osis: 'PSA.3.1',
            source: 'test',
            rationale: 'Test moment',
            status: 'draft',
            model: 'test',
            promptVersion: 'test',
            runId: 'edit-key-test',
          },
          {
            kind: 'note',
            groupKey: '3JN.1.1',
            itemKey: '3JN.1.1',
            position: 1,
            osis: '3JN.1.1',
            source: 'test',
            rationale: 'Test note',
            status: 'draft',
            model: 'test',
            promptVersion: 'test',
            runId: 'edit-key-test',
            payload: { note: 'A note.' },
          },
          {
            kind: 'context',
            groupKey: 'JUD.1.1',
            itemKey: 'JUD.1.1',
            position: 1,
            osis: 'JUD.1.1',
            source: 'test',
            rationale: 'Test context',
            status: 'draft',
            model: 'test',
            promptVersion: 'test',
            runId: 'edit-key-test',
            payload: { about: 'About.', relatedVerses: [] },
          },
          {
            kind: 'votd',
            groupKey: '02',
            itemKey: '02-29',
            position: 29,
            osis: 'PSA.150.1',
            source: 'test',
            rationale: 'Test VOTD',
            status: 'draft',
            model: 'test',
            promptVersion: 'test',
            runId: 'edit-key-test',
          },
        ])
        .returning({ id: drafts.id, kind: drafts.kind });

      for (const row of rows) {
        const osis =
          row.kind === 'moment_verse'
            ? 'PSA.3.2'
            : row.kind === 'note'
              ? '3JN.1.2'
              : row.kind === 'context'
                ? 'JUD.1.2'
                : 'PSA.150.2';
        await editDraft(tx, row.id, osis, 'Edited rationale');
      }

      const edited = await tx
        .select({
          kind: drafts.kind,
          groupKey: drafts.groupKey,
          itemKey: drafts.itemKey,
          osis: drafts.osis,
        })
        .from(drafts)
        .where(sql`${drafts.runId} = 'edit-key-test'`);
      const byKind = Object.fromEntries(edited.map((row) => [row.kind, row]));
      expect(byKind).toEqual({
        moment_verse: {
          kind: 'moment_verse',
          groupKey: 'test-edit',
          itemKey: 'PSA.3.2',
          osis: 'PSA.3.2',
        },
        note: {
          kind: 'note',
          groupKey: '3JN.1.2',
          itemKey: '3JN.1.2',
          osis: '3JN.1.2',
        },
        context: {
          kind: 'context',
          groupKey: 'JUD.1.2',
          itemKey: 'JUD.1.2',
          osis: 'JUD.1.2',
        },
        votd: {
          kind: 'votd',
          groupKey: '02',
          itemKey: '02-29',
          osis: 'PSA.150.2',
        },
      });
    });
  });

  it('updates and audits only drafts that are still in review', async () => {
    await rolledBack(async (tx) => {
      const rows = await tx
        .insert(drafts)
        .values([
          {
            kind: 'moment_verse',
            groupKey: 'test-concurrency-approved',
            itemKey: 'PSA.3.1',
            position: 1,
            osis: 'PSA.3.1',
            source: 'test',
            rationale: 'Already approved',
            status: 'approved',
            model: 'test',
            promptVersion: 'test',
            runId: 'concurrency-test',
            reviewedAt: new Date(),
          },
          {
            kind: 'moment_verse',
            groupKey: 'test-concurrency-draft',
            itemKey: 'PSA.3.2',
            position: 1,
            osis: 'PSA.3.2',
            source: 'test',
            rationale: 'Still a draft',
            status: 'draft',
            model: 'test',
            promptVersion: 'test',
            runId: 'concurrency-test',
          },
        ])
        .returning({ id: drafts.id });
      const approvedId = rows[0]?.id ?? 0;
      const draftId = rows[1]?.id ?? 0;

      await expect(reviewDraft(tx, approvedId, 'reject')).rejects.toThrow('Draft is not in review');
      await expect(editDraft(tx, approvedId, 'PSA.3.3', 'Unexpected edit')).rejects.toThrow(
        'Draft is not in review',
      );
      expect(await reviewBulk(tx, [approvedId, draftId], 'reject')).toBe(1);

      const [approved, rejected] = await tx
        .select({ id: drafts.id, status: drafts.status })
        .from(drafts)
        .where(sql`${drafts.id} IN (${approvedId}, ${draftId})`)
        .orderBy(drafts.id);
      expect(approved).toEqual({ id: approvedId, status: 'approved' });
      expect(rejected).toEqual({ id: draftId, status: 'rejected' });

      const auditIds = await tx
        .execute<{ target_id: string }>(
          sql`SELECT target_id FROM admin_audit_log
              WHERE action = 'reject' AND target_id IN (${String(approvedId)}, ${String(draftId)})`,
        )
        .then((result) => result.rows.map((row) => row.target_id));
      expect(auditIds).toEqual([String(draftId)]);
    });
  });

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
