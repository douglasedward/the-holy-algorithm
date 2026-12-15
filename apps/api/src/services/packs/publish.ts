import { createHash } from 'node:crypto';
import type { PackManifest, PackName } from '@lamp/shared/schemas';
import { HELPLINES } from '../../content/helplines';
import { audit } from '../../db/admin';
import { findDatasets, findTranslations } from '../../db/bible';
import type { Queryable } from '../../db/client';
import {
  findApproved,
  insertCurrentPackVersion,
  lockPublishing,
  reservePackVersion,
} from '../../db/packs';
import { buildPacks } from './build';
import type { PackStore } from './store';

/**
 * Publishes a new pack version from the approved content: one builder for the CLI script
 * (unit 7) and the admin's Publish (unit 8). Under the publish lock it builds and checks
 * every file, uploads them to `packs/{version}/{name}.json`, then records the version and
 * makes it current, all in one transaction. A failure before the commit leaves no version.
 * See "Moments Content and Packs" in context/architecture.md.
 */
export async function publishPacks(db: Queryable, store: PackStore): Promise<PackManifest> {
  let reserved: { version: number; files: Awaited<ReturnType<typeof buildPacks>> } | undefined;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      reserved = await db.transaction(
        async (tx) => {
          await lockPublishing(tx);
          const version = await reservePackVersion(tx);
          const momentVerses = await findApproved(tx, 'moment_verse');
          const votd = await findApproved(tx, 'votd');
          const notes = await findApproved(tx, 'note');
          const contexts = await findApproved(tx, 'context');
          const translations = await findTranslations(tx);
          const datasets = await findDatasets(tx);
          return {
            version,
            files: buildPacks({
              momentVerses,
              votd,
              notes,
              contexts,
              translations,
              datasets,
              helplines: HELPLINES,
            }),
          };
        },
        { isolationLevel: 'repeatable read', accessMode: 'read write' },
      );
      break;
    } catch (error) {
      const code =
        error instanceof Error && 'code' in error
          ? (error as Error & { code?: string }).code
          : error instanceof Error &&
              'cause' in error &&
              error.cause instanceof Error &&
              'code' in error.cause
            ? (error.cause as Error & { code?: string }).code
            : undefined;
      if (code !== '23505' || attempt === 2) throw error;
    }
  }
  if (!reserved) throw new Error("pack reservation wasn't created");
  const { version, files } = reserved;

  const uploaded: Array<{
    name: PackName;
    url: string;
    sha256: string;
    bytes: number;
    body: string;
  }> = [];
  for (const file of files) {
    const url = await store.put(`packs/${version}/${file.name}.json`, file.body);
    const bytes = Buffer.from(file.body, 'utf-8');
    uploaded.push({
      name: file.name,
      url,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      bytes: bytes.length,
      body: file.body,
    });
  }

  const publishedAt = await db.transaction(async (tx) => {
    await lockPublishing(tx);
    const publishedAt = await insertCurrentPackVersion(tx, version, uploaded);
    await audit(
      tx,
      'publish',
      'pack',
      String(version),
      JSON.stringify({
        version,
        publishedAt: publishedAt.toISOString(),
        files: uploaded.map(({ name, url, sha256, bytes }) => ({ name, url, sha256, bytes })),
      }),
    );
    return publishedAt;
  });
  return {
    version,
    publishedAt: publishedAt.toISOString(),
    files: uploaded.map(({ name, url, sha256, bytes }) => ({ name, url, sha256, bytes })),
  };
}
