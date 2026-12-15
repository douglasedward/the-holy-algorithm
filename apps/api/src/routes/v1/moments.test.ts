import { MOMENTS } from '@lamp/shared/moments';
import { ApiErrorResponse, MomentResponse, MomentsResponse } from '@lamp/shared/schemas';
import { describe, expect, it } from 'vitest';
import { app } from '../../app';
import { PACK_CACHE_CONTROL } from '../../lib/cache';
import { sampleMomentVerses } from '../../test/content';
import { hasTestDatabase, withNoCurrentPack } from '../../test/sample';

describe('GET /v1/moments/:id with an unknown moment', () => {
  it('is a 400 invalid_moment, checked before the database', async () => {
    const res = await app.request('/v1/moments/sad');
    const body = ApiErrorResponse.parse(await res.json());

    expect(res.status).toBe(400);
    expect(body.error.code).toBe('invalid_moment');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });
});

describe.skipIf(!hasTestDatabase)('GET /v1/moments', () => {
  it('returns typed 404 responses before a pack is published', async () => {
    await withNoCurrentPack(async () => {
      for (const route of ['/v1/packs/manifest', '/v1/moments', '/v1/moments/anxious']) {
        const res = await app.request(route);
        const body = ApiErrorResponse.parse(await res.json());
        expect(res.status).toBe(404);
        expect(body.error.code).toBe('not_found');
        expect(res.headers.get('Cache-Control')).toBe('no-store');
      }
    });
  });

  it('lists the moments of the current pack in chip order', async () => {
    const res = await app.request('/v1/moments');
    const body = MomentsResponse.parse(await res.json());

    expect(res.status).toBe(200);
    expect(body.packVersion).toBe(1);
    expect(body.moments).toEqual(MOMENTS.map((m) => ({ id: m.id, label: m.label, count: 12 })));
    expect(res.headers.get('Cache-Control')).toBe(PACK_CACHE_CONTROL);
  });

  it('is cached for five minutes, with a strong ETag and 304', async () => {
    const first = await app.request('/v1/moments');
    const etag = first.headers.get('ETag') ?? '';
    const second = await app.request('/v1/moments', {
      headers: { 'If-None-Match': etag },
    });

    expect(first.headers.get('Cache-Control')).toBe(PACK_CACHE_CONTROL);
    expect(etag).toMatch(/^"[^"]+"$/);
    expect(second.status).toBe(304);
  });
});

describe.skipIf(!hasTestDatabase)('GET /v1/moments/:id', () => {
  it("returns the moment's verses in feed order, as labeled references", async () => {
    const res = await app.request('/v1/moments/big-decision');
    const body = MomentResponse.parse(await res.json());
    const expected = sampleMomentVerses.filter((r) => r.groupKey === 'big-decision');

    expect(res.status).toBe(200);
    expect(body).toMatchObject({ packVersion: 1, id: 'big-decision', label: 'Big decision' });
    expect(body.verses.map((v) => v.osis)).toEqual(expected.map((r) => r.osis));
    for (const verse of body.verses) {
      expect(verse.reference).toMatch(/^(?:[1-3] )?[A-Z][a-z ]+ \d+:\d+(–\d+)?$/);
      expect(verse.translation).toBe('BSB');
      expect(verse).not.toHaveProperty('text');
    }
  });

  it('is cached for five minutes, with a 304', async () => {
    const first = await app.request('/v1/moments/anxious');
    const etag = first.headers.get('ETag') ?? '';
    const second = await app.request('/v1/moments/anxious', {
      headers: { 'If-None-Match': etag },
    });
    expect(first.headers.get('Cache-Control')).toBe(PACK_CACHE_CONTROL);
    expect(etag).toMatch(/^"[^"]+"$/);
    expect(second.status).toBe(304);
  });
});
