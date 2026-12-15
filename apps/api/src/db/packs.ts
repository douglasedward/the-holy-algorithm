// Reads of the approved content and the published packs, and the publish write. The only
// SQL the publish service and the pack routes run.
import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import type { Queryable } from './client';
import { drafts, packFiles, packReservations, packVersions } from './schema';

export type DraftKind = 'moment_verse' | 'votd' | 'note' | 'context';

export interface ApprovedRow {
  groupKey: string;
  itemKey: string;
  position: number;
  osis: string;
  payload?: unknown;
}

/** The approved rows of a kind: the content. In group, then position, order. */
export function findApproved(db: Queryable, kind: DraftKind): Promise<ApprovedRow[]> {
  return db
    .select({
      groupKey: drafts.groupKey,
      itemKey: drafts.itemKey,
      position: drafts.position,
      osis: drafts.osis,
      payload: drafts.payload,
    })
    .from(drafts)
    .where(and(eq(drafts.kind, kind), eq(drafts.status, 'approved')))
    .orderBy(asc(drafts.groupKey), asc(drafts.position));
}

export interface CurrentPack {
  version: number;
  publishedAt: Date;
}

export async function findCurrentPack(db: Queryable): Promise<CurrentPack | undefined> {
  const [row] = await db
    .select({ version: packVersions.version, publishedAt: packVersions.publishedAt })
    .from(packVersions)
    .where(eq(packVersions.current, true));
  return row;
}

export function findPackFiles(db: Queryable, version: number) {
  return db
    .select({
      name: packFiles.name,
      url: packFiles.url,
      sha256: packFiles.sha256,
      bytes: packFiles.bytes,
    })
    .from(packFiles)
    .where(eq(packFiles.version, version));
}

/** One file of the current version, with the version it belongs to. */
export async function findCurrentPackFile(
  db: Queryable,
  name: string,
): Promise<{ version: number; body: string } | undefined> {
  const [row] = await db
    .select({ version: packFiles.version, body: packFiles.body })
    .from(packFiles)
    .innerJoin(packVersions, eq(packVersions.version, packFiles.version))
    .where(and(eq(packVersions.current, true), eq(packFiles.name, name)));
  return row;
}

// Any constant both publishers agree on; it only serializes publishing.
const PUBLISH_LOCK = 7_011_001;

/** Serializes publishes until the transaction ends. */
export async function lockPublishing(tx: Queryable): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${PUBLISH_LOCK})`);
}

/** The next version number: one past the last committed version. */
export async function nextPackVersion(tx: Queryable): Promise<number> {
  const [last] = await tx
    .select({ version: packVersions.version })
    .from(packVersions)
    .orderBy(desc(packVersions.version))
    .limit(1);
  return (last?.version ?? 0) + 1;
}

/** Reserve a never-published version before any Blob upload starts. */
export async function reservePackVersion(tx: Queryable): Promise<number> {
  const [lastCommitted] = await tx
    .select({ version: packVersions.version })
    .from(packVersions)
    .orderBy(desc(packVersions.version))
    .limit(1);
  const [lastReserved] = await tx
    .select({ version: packReservations.version })
    .from(packReservations)
    .orderBy(desc(packReservations.version))
    .limit(1);
  const version = Math.max(lastCommitted?.version ?? 0, lastReserved?.version ?? 0) + 1;
  await tx.insert(packReservations).values({ version });
  return version;
}

export interface PackFileRow {
  name: string;
  url: string;
  sha256: string;
  bytes: number;
  body: string;
}

/** Records a version and its files, and makes it the current one. Returns its time. */
export async function insertCurrentPackVersion(
  tx: Queryable,
  version: number,
  files: PackFileRow[],
): Promise<Date> {
  const [higher] = await tx
    .select({ version: packVersions.version })
    .from(packVersions)
    .where(gt(packVersions.version, version))
    .orderBy(desc(packVersions.version))
    .limit(1);
  if (higher) throw new Error(`pack version ${higher.version} is already current`);
  await tx.update(packVersions).set({ current: false }).where(eq(packVersions.current, true));
  const [row] = await tx
    .insert(packVersions)
    .values({ version, current: true })
    .returning({ publishedAt: packVersions.publishedAt });
  await tx.insert(packFiles).values(files.map((f) => ({ version, ...f })));
  if (!row) throw new Error(`pack version ${version} wasn't recorded`);
  return row.publishedAt;
}
