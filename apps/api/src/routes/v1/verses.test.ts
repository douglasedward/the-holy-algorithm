import { ApiErrorResponse, VerseResponse } from '@lamp/shared/schemas';
import { describe, expect, it } from 'vitest';
import { app } from '../../app';
import { TEXT_CACHE_CONTROL } from '../../lib/cache';
import { hasTestDatabase, verseText } from '../../test/sample';

async function errorOf(res: Response) {
  return ApiErrorResponse.parse(await res.json()).error;
}

describe.skipIf(!hasTestDatabase)('GET /v1/verses/:osis', () => {
  it('returns one verse with its reference and translation, BSB by default', async () => {
    const res = await app.request('/v1/verses/PHP.4.6');

    expect(res.status).toBe(200);
    expect(VerseResponse.parse(await res.json())).toEqual({
      osis: 'PHP.4.6',
      reference: 'Philippians 4:6',
      translation: 'BSB',
      text: verseText('BSB', 'PHP.4.6'),
    });
  });

  it('serves the translation asked for', async () => {
    const res = await app.request('/v1/verses/PHP.4.6?translation=KJV');

    expect(await res.json()).toMatchObject({
      translation: 'KJV',
      text: verseText('KJV', 'PHP.4.6'),
    });
  });

  it('reports a verse the translation omits, never an empty quote', async () => {
    const omitted = await app.request('/v1/verses/ACT.8.37?translation=BSB');
    const kept = await app.request('/v1/verses/ACT.8.37?translation=KJV');

    expect(await omitted.json()).toEqual({
      osis: 'ACT.8.37',
      reference: 'Acts 8:37',
      translation: 'BSB',
      omitted: true,
    });
    expect(await kept.json()).toMatchObject({ text: verseText('KJV', 'ACT.8.37') });
  });

  it('sets a strong ETag and the text Cache-Control', async () => {
    const res = await app.request('/v1/verses/PHP.4.6');

    expect(res.headers.get('etag')).toMatch(/^"[0-9a-f]+"$/);
    expect(res.headers.get('cache-control')).toBe(TEXT_CACHE_CONTROL);
  });

  it('answers 304 to a matching If-None-Match, keeping the cache headers', async () => {
    const first = await app.request('/v1/verses/PHP.4.6');
    const etag = first.headers.get('etag') ?? '';
    const second = await app.request('/v1/verses/PHP.4.6', {
      headers: { 'If-None-Match': etag },
    });

    expect(second.status).toBe(304);
    expect(second.headers.get('etag')).toBe(etag);
    expect(second.headers.get('cache-control')).toBe(TEXT_CACHE_CONTROL);
    expect(await second.text()).toBe('');
  });

  it('gives each translation its own ETag', async () => {
    const bsb = await app.request('/v1/verses/PHP.4.6?translation=BSB');
    const kjv = await app.request('/v1/verses/PHP.4.6?translation=KJV');

    expect(bsb.headers.get('etag')).not.toBe(kjv.headers.get('etag'));
  });

  it.each([
    ['a range', 'PHP.4.6-PHP.4.7'],
    ['a chapter', 'PHP.4'],
  ])('rejects %s with not_a_verse, pointing to /v1/passages', async (_, osis) => {
    const res = await app.request(`/v1/verses/${osis}`);

    expect(res.status).toBe(400);
    const error = await errorOf(res);
    expect(error.code).toBe('not_a_verse');
    expect(error.message).toContain(`/v1/passages/${osis}`);
  });

  it.each([
    ['verse 0, never widened to the chapter', 'JHN.3.0', 'verse_out_of_range'],
    ['an OSIS book name', 'Phil.4.6', 'unknown_book'],
    ['a display reference', 'Philippians 4:6', 'syntax'],
    ['a chapter past the book', 'PHP.5.1', 'chapter_out_of_range'],
    ['a leading zero', 'PHP.4.06', 'syntax'],
  ])('rejects %s with invalid_reference and its code', async (_, osis, code) => {
    const res = await app.request(`/v1/verses/${encodeURIComponent(osis)}`);

    expect(res.status).toBe(400);
    const error = await errorOf(res);
    expect(error.code).toBe('invalid_reference');
    expect(error.message).toContain(code);
  });

  it('answers 404 for a verse past the end of its chapter', async () => {
    const res = await app.request('/v1/verses/PHP.4.24');

    expect(res.status).toBe(404);
    expect((await errorOf(res)).code).toBe('not_found');
  });

  it.each(['ASV', 'bsb', ''])('rejects translation=%j with invalid_translation', async (t) => {
    const res = await app.request(`/v1/verses/PHP.4.6?translation=${t}`);

    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe('invalid_translation');
  });

  it('sends errors with no-store and no ETag', async () => {
    const res = await app.request('/v1/verses/PHP.4.24');

    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('etag')).toBeNull();
  });
});
