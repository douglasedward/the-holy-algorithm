import { ApiErrorResponse } from '@lamp/shared/schemas';
import { describe, expect, it } from 'vitest';
import { app } from '../../app';
import { PACK_CACHE_CONTROL } from '../../lib/cache';
import { hasTestDatabase } from '../../test/sample';

describe('GET /v1/context/:osis', () => {
  it('rejects a chapter as not a verse reference', async () => {
    const response = await app.request('/v1/context/PSA.34');
    expect(response.status).toBe(400);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it.skipIf(!hasTestDatabase)(
    'returns the published context with a strong ETag and cache policy',
    async () => {
      const first = await app.request('/v1/context/PHP.4.6');
      const body = await first.json();
      const etag = first.headers.get('ETag') ?? '';
      const second = await app.request('/v1/context/PHP.4.6', {
        headers: { 'If-None-Match': etag },
      });

      expect(first.status).toBe(200);
      expect(body).toEqual({
        packVersion: 1,
        osis: 'PHP.4.6',
        reference: 'Philippians 4:6',
        about: 'Synthetic context used only by the API route tests.',
        relatedVerses: [{ osis: 'PHP.4.7', reference: 'Philippians 4:7' }],
      });
      expect(first.headers.get('Cache-Control')).toBe(PACK_CACHE_CONTROL);
      expect(etag).toMatch(/^"[^"]+"$/);
      expect(second.status).toBe(304);
    },
  );

  it.skipIf(!hasTestDatabase)('returns a typed 404 when no context exists', async () => {
    const response = await app.request('/v1/context/PHP.4.7');
    const body = ApiErrorResponse.parse(await response.json());

    expect(response.status).toBe(404);
    expect(body.error.code).toBe('not_found');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
});
