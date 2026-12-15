import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Queryable } from '../db/client';
import { adminAuditLog, drafts, packVersions } from '../db/schema';

export type DraftStatus = 'draft' | 'approved' | 'rejected';
export type DraftAction = 'approve' | 'reject';

export interface AdminDraft {
  id: number;
  kind: 'moment_verse' | 'votd' | 'note' | 'context';
  groupKey: string;
  itemKey: string;
  position: number;
  osis: string;
  source: string;
  rationale: string;
  status: DraftStatus;
  model: string;
  promptVersion: string;
  runId: string;
  createdAt: Date;
  reviewedAt: Date | null;
  payload: unknown;
}

export async function listDrafts(
  db: Queryable,
  kind: 'moment_verse' | 'votd' | 'note' | 'context' | undefined,
  status: DraftStatus | undefined,
): Promise<AdminDraft[]> {
  const conditions = [];
  if (kind) conditions.push(eq(drafts.kind, kind));
  if (status) conditions.push(eq(drafts.status, status));
  const rows = await db
    .select({
      id: drafts.id,
      kind: drafts.kind,
      groupKey: drafts.groupKey,
      itemKey: drafts.itemKey,
      position: drafts.position,
      osis: drafts.osis,
      source: drafts.source,
      rationale: drafts.rationale,
      status: drafts.status,
      model: drafts.model,
      promptVersion: drafts.promptVersion,
      runId: drafts.runId,
      createdAt: drafts.createdAt,
      reviewedAt: drafts.reviewedAt,
      payload: drafts.payload,
    })
    .from(drafts)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(drafts.kind, drafts.groupKey, drafts.position);
  return rows.map((row) => ({
    ...row,
    kind:
      row.kind === 'votd'
        ? 'votd'
        : row.kind === 'note'
          ? 'note'
          : row.kind === 'context'
            ? 'context'
            : 'moment_verse',
    status:
      row.status === 'approved' ? 'approved' : row.status === 'rejected' ? 'rejected' : 'draft',
  }));
}

export async function audit(
  db: Queryable,
  action: 'approve' | 'reject' | 'edit' | 'publish' | 'rollback',
  targetKind: string,
  targetId: string,
  details?: string,
): Promise<void> {
  await db.insert(adminAuditLog).values({ action, targetKind, targetId, details });
}

export async function reviewDraft(db: Queryable, id: number, action: DraftAction): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: drafts.id })
      .from(drafts)
      .where(and(eq(drafts.id, id), eq(drafts.status, 'draft')))
      .limit(1);
    if (!row) throw new Error('Draft is not in review');
    await tx
      .update(drafts)
      .set({ status: action === 'approve' ? 'approved' : 'rejected', reviewedAt: new Date() })
      .where(eq(drafts.id, id));
    await audit(tx, action === 'approve' ? 'approve' : 'reject', 'draft', String(id));
  });
}

export async function reviewBulk(
  db: Queryable,
  ids: number[],
  action: DraftAction,
): Promise<number> {
  if (ids.length === 0) return 0;
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: drafts.id })
      .from(drafts)
      .where(and(inArray(drafts.id, ids), eq(drafts.status, 'draft')));
    if (rows.length === 0) return 0;
    await tx
      .update(drafts)
      .set({ status: action === 'approve' ? 'approved' : 'rejected', reviewedAt: new Date() })
      .where(
        inArray(
          drafts.id,
          rows.map((row) => row.id),
        ),
      );
    for (const row of rows) {
      await audit(tx, action === 'approve' ? 'approve' : 'reject', 'draft', String(row.id));
    }
    return rows.length;
  });
}

export async function editDraft(
  db: Queryable,
  id: number,
  osis: string,
  rationale: string,
  payload?: unknown,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: drafts.id })
      .from(drafts)
      .where(and(eq(drafts.id, id), eq(drafts.status, 'draft')))
      .limit(1);
    if (!row) throw new Error('Draft is not in review');
    await tx
      .update(drafts)
      .set(payload === undefined ? { osis, rationale } : { osis, rationale, payload })
      .where(eq(drafts.id, id));
    await audit(tx, 'edit', 'draft', String(id), `osis=${osis}`);
  });
}

export function listPackVersions(db: Queryable) {
  return db
    .select({
      version: packVersions.version,
      publishedAt: packVersions.publishedAt,
      current: packVersions.current,
    })
    .from(packVersions)
    .orderBy(desc(packVersions.version));
}

export async function rollbackPack(db: Queryable, version: number): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ version: packVersions.version })
      .from(packVersions)
      .where(eq(packVersions.version, version))
      .limit(1);
    if (!row) throw new Error('Pack version not found');
    await tx.update(packVersions).set({ current: false }).where(eq(packVersions.current, true));
    await tx.update(packVersions).set({ current: true }).where(eq(packVersions.version, version));
    await audit(tx, 'rollback', 'pack', String(version));
  });
}
