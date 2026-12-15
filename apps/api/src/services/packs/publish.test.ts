import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { getDb, type Queryable } from '../../db/client';
import { insertCurrentPackVersion } from '../../db/packs';
import { NotFoundError } from '../../lib/errors';
import { memoryStore } from '../../test/memory-store';
import { hasTestDatabase } from '../../test/sample';
import { PublishError } from './build';
import { publishPacks } from './publish';
import { getManifest } from './read';

// The global setup published the sample content as version 1. Each test here runs in a
// transaction that is rolled back, so the route tests keep seeing version 1.
class Rollback extends Error {}

async function rolledBack(test: (tx: Queryable) => Promise<void>): Promise<void> {
  try {
    await getDb().transaction(async (tx) => {
      await test(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

async function versions(tx: Queryable): Promise<{ version: number; current: boolean }[]> {
  const result = await tx.execute<{ version: number; current: boolean }>(
    sql`SELECT version, current FROM pack_versions ORDER BY version`,
  );
  return result.rows;
}

describe.skipIf(!hasTestDatabase)('publishPacks', () => {
  it('uploads a new version and makes it current', async () => {
    await rolledBack(async (tx) => {
      const store = memoryStore();
      const manifest = await publishPacks(tx, store);

      expect(manifest.version).toBe(2);
      expect([...store.files.keys()]).toEqual([
        'packs/2/moments.json',
        'packs/2/votd.json',
        'packs/2/helplines.json',
        'packs/2/sources.json',
        'packs/2/notes.json',
        'packs/2/context.json',
      ]);
      for (const file of manifest.files) {
        const body = store.files.get(`packs/2/${file.name}.json`) ?? '';
        expect(file.sha256).toBe(createHash('sha256').update(body).digest('hex'));
        expect(file.bytes).toBe(Buffer.byteLength(body));
        expect(file.url).toBe(`https://blob.test/packs/2/${file.name}.json`);
      }
      expect(await versions(tx)).toEqual([
        { version: 1, current: false },
        { version: 2, current: true },
      ]);
      expect(await getManifest(tx)).toEqual(manifest);
      const [publishAudit] = await tx
        .execute<{ target_id: string; details: string }>(
          sql`SELECT target_id, details FROM admin_audit_log
              WHERE action = 'publish' AND target_id = '2'
              ORDER BY id DESC LIMIT 1`,
        )
        .then((result) => result.rows);
      expect(publishAudit).toEqual({ target_id: '2', details: JSON.stringify(manifest) });
    });
  });

  it('gives the same bytes when the content has not changed', async () => {
    await rolledBack(async (tx) => {
      const first = await publishPacks(tx, memoryStore());
      const second = await publishPacks(tx, memoryStore());
      expect(second.version).toBe(first.version + 1);
      expect(second.files.map((f) => f.sha256)).toEqual(first.files.map((f) => f.sha256));
    });
  });

  it('uploads nothing when the content is incomplete', async () => {
    await rolledBack(async (tx) => {
      await tx.execute(
        sql`UPDATE drafts SET status = 'rejected' WHERE kind = 'moment_verse' AND group_key = 'angry' AND position = 3`,
      );
      const store = memoryStore();
      await expect(publishPacks(tx, store)).rejects.toThrow(PublishError);
      expect(store.files.size).toBe(0);
      expect(await versions(tx)).toEqual([{ version: 1, current: true }]);
    });
  });

  it('records no version after failure and retries at a new reserved number', async () => {
    await rolledBack(async (tx) => {
      const store = memoryStore();
      store.put = async (pathname) => {
        if (pathname.endsWith('votd.json')) throw new Error('blob unavailable');
        if (store.files.has(pathname)) throw new Error(`blob path already exists: ${pathname}`);
        store.files.set(pathname, '');
        return `https://blob.test/${pathname}`;
      };
      await expect(publishPacks(tx, store)).rejects.toThrow('blob unavailable');
      expect(await versions(tx)).toEqual([{ version: 1, current: true }]);

      store.put = async (pathname, body) => {
        if (store.files.has(pathname)) throw new Error(`blob path already exists: ${pathname}`);
        store.files.set(pathname, body);
        return `https://blob.test/${pathname}`;
      };
      const manifest = await publishPacks(tx, store);
      expect(manifest.version).toBe(3);
      expect(store.files.has('packs/2/moments.json')).toBe(true);
      expect([...store.files.keys()].some((path) => path.startsWith('packs/3/'))).toBe(true);
    });
  });

  it('does not let an older publication replace a newer one', async () => {
    await rolledBack(async (tx) => {
      await tx.execute(sql`UPDATE pack_versions SET current = false WHERE version = 1`);
      await tx.execute(
        sql`INSERT INTO pack_versions (version, published_at, current) VALUES (2, now(), true)
            ON CONFLICT (version) DO UPDATE SET current = true`,
      );
      await expect(insertCurrentPackVersion(tx, 1, [])).rejects.toThrow('already current');
    });
  });

  it('leaves the read routes with nothing to serve before the first publish', async () => {
    await rolledBack(async (tx) => {
      await tx.execute(sql`UPDATE pack_versions SET current = false`);
      await expect(getManifest(tx)).rejects.toThrow(NotFoundError);
    });
  });
});
