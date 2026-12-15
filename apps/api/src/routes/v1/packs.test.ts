import { PackManifest } from '@lamp/shared/schemas';
import { describe, expect, it } from 'vitest';
import { app } from '../../app';
import { PACK_CACHE_CONTROL } from '../../lib/cache';
import { hasTestDatabase } from '../../test/sample';

describe.skipIf(!hasTestDatabase)('GET /v1/packs/manifest', () => {
  it('names the current version and every file with its hash', async () => {
    const res = await app.request('/v1/packs/manifest');
    const body = PackManifest.parse(await res.json());

    expect(res.status).toBe(200);
    expect(body.version).toBe(1);
    expect(body.files.map((f) => f.name)).toEqual([
      'moments',
      'votd',
      'helplines',
      'sources',
      'notes',
      'context',
    ]);
    expect(body.files[0]?.url).toBe('https://blob.test/packs/1/moments.json');
  });

  it('is cached for five minutes, with a 304', async () => {
    const first = await app.request('/v1/packs/manifest');
    const etag = first.headers.get('ETag') ?? '';
    const second = await app.request('/v1/packs/manifest', {
      headers: { 'If-None-Match': etag },
    });

    expect(first.headers.get('Cache-Control')).toBe(PACK_CACHE_CONTROL);
    expect(etag).toMatch(/^"[^"]+"$/);
    expect(second.status).toBe(304);
  });
});
