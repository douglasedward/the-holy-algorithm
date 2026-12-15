import { createHash } from 'node:crypto';
import type { PackManifest, PackName } from '@lamp/shared/schemas';
import { HELPLINES } from '../../content/helplines';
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
  const version = await db.transaction(async (tx) => {
    await lockPublishing(tx);
    return reservePackVersion(tx);
  });

  const files = await db.transaction(
    async (tx) => {
      // Build only after the version is reserved, before any Blob upload starts.
      // One repeatable-read snapshot keeps every pack file at the same approval state.
      const momentVerses = await findApproved(tx, 'moment_verse');
      const votd = await findApproved(tx, 'votd');
      const translations = await findTranslations(tx);
      const datasets = await findDatasets(tx);
      return buildPacks({
        momentVerses,
        votd,
        translations,
        datasets,
        helplines: HELPLINES,
      });
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );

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
    return publishedAt;
  });
  return {
    version,
    publishedAt: publishedAt.toISOString(),
    files: uploaded.map(({ name, url, sha256, bytes }) => ({ name, url, sha256, bytes })),
  };
}
