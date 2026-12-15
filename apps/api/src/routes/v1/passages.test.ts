import { ApiErrorResponse, PassageResponse } from '@lamp/shared/schemas';
import { describe, expect, it } from 'vitest';
import { app } from '../../app';
import { TEXT_CACHE_CONTROL } from '../../lib/cache';
import { chapter, hasTestDatabase, verseText } from '../../test/sample';

async function passage(path: string) {
  const res = await app.request(path);
  expect(res.status).toBe(200);
  return PassageResponse.parse(await res.json());
}

function osisOf(p: PassageResponse) {
  return p.chapters.map((c) => [c.osis, c.verses.map((v) => v.osis)]);
}

describe.skipIf(!hasTestDatabase)('GET /v1/passages/:osis', () => {
  it('returns a verse range under its chapter, labeled once for every verse', async () => {
    const p = await passage('/v1/passages/PHP.4.6-PHP.4.7');

    expect(p).toEqual({
      osis: 'PHP.4.6-PHP.4.7',
      reference: 'Philippians 4:6–7',
      translation: 'BSB',
      chapters: [
        {
          osis: 'PHP.4',
          verses: [
            { osis: 'PHP.4.6', text: verseText('BSB', 'PHP.4.6') },
            { osis: 'PHP.4.7', text: verseText('BSB', 'PHP.4.7') },
          ],
        },
      ],
    });
  });

  it('serves a single verse too', async () => {
    const p = await passage('/v1/passages/PHP.4.6?translation=WEB');

    expect(p.reference).toBe('Philippians 4:6');
    expect(p.chapters[0]?.verses).toEqual([{ osis: 'PHP.4.6', text: verseText('WEB', 'PHP.4.6') }]);
  });

  it('returns a whole chapter with its superscription, kept out of verse 1', async () => {
    const p = await passage('/v1/passages/PSA.34?translation=KJV');
    const psalm = chapter('KJV', 'PSA.34');
    const [only] = p.chapters;

    expect(p.reference).toBe('Psalm 34');
    expect(only?.superscription).toBe(psalm.superscription);
    expect(only?.verses).toHaveLength(psalm.verse_count);
    expect(only?.verses[0]).toEqual({ osis: 'PSA.34.1', text: verseText('KJV', 'PSA.34.1') });
  });

  it('carries the superscription only when the passage includes verse 1', async () => {
    const opening = await passage('/v1/passages/PSA.34.1-PSA.34.3');
    const later = await passage('/v1/passages/PSA.34.12-PSA.34.22');

    expect(opening.chapters[0]?.superscription).toBe(chapter('BSB', 'PSA.34').superscription);
    expect(later.chapters[0]).not.toHaveProperty('superscription');
  });

  it('groups a cross-chapter range by chapter, with the second chapter’s title', async () => {
    const p = await passage('/v1/passages/PSA.34.21-PSA.35.2');

    expect(p.reference).toBe('Psalm 34:21–35:2');
    expect(osisOf(p)).toEqual([
      ['PSA.34', ['PSA.34.21', 'PSA.34.22']],
      ['PSA.35', ['PSA.35.1', 'PSA.35.2']],
    ]);
    expect(p.chapters[0]).not.toHaveProperty('superscription');
    expect(p.chapters[1]?.superscription).toBe(chapter('BSB', 'PSA.35').superscription);
  });

  it('returns a chapter range in full', async () => {
    const p = await passage('/v1/passages/PSA.34-PSA.35');

    expect(p.reference).toBe('Psalms 34–35');
    expect(p.chapters.map((c) => [c.osis, c.verses.length, Boolean(c.superscription)])).toEqual([
      ['PSA.34', chapter('BSB', 'PSA.34').verse_count, true],
      ['PSA.35', chapter('BSB', 'PSA.35').verse_count, true],
    ]);
  });

  it('keeps an omitted verse in place, in order', async () => {
    const p = await passage('/v1/passages/ACT.8.36-ACT.8.38');

    expect(p.chapters[0]?.verses).toEqual([
      { osis: 'ACT.8.36', text: verseText('BSB', 'ACT.8.36') },
      { osis: 'ACT.8.37', omitted: true },
      { osis: 'ACT.8.38', text: verseText('BSB', 'ACT.8.38') },
    ]);
  });

  it('sets a strong ETag and Cache-Control, and answers 304', async () => {
    const first = await app.request('/v1/passages/PSA.34');
    const etag = first.headers.get('etag') ?? '';
    const second = await app.request('/v1/passages/PSA.34', {
      headers: { 'If-None-Match': etag },
    });

    expect(etag).toMatch(/^"[0-9a-f]+"$/);
    expect(first.headers.get('cache-control')).toBe(TEXT_CACHE_CONTROL);
    expect(second.status).toBe(304);
  });

  it.each([
    ['a range past the end of its chapter', 'PHP.4.20-PHP.4.24'],
    ['a range starting past the end of its chapter', 'PHP.4.24-PHP.4.25'],
    ['a chapter not in the text', 'PSA.36'],
    ['a range into a chapter not in the text', 'PSA.35.20-PSA.36.2'],
  ])('answers 404 for %s', async (_, osis) => {
    const res = await app.request(`/v1/passages/${osis}`);

    expect(res.status).toBe(404);
    expect(ApiErrorResponse.parse(await res.json()).error.code).toBe('not_found');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it.each([
    ['a reversed range', 'PHP.4.7-PHP.4.6', 'reversed_range'],
    ['a range across books', 'PHP.4.6-COL.1.1', 'cross_book_range'],
    ['mixed granularity', 'PSA.34-PSA.35.2', 'syntax'],
    ['verse 0', 'PSA.34.0-PSA.34.3', 'verse_out_of_range'],
  ])('rejects %s with invalid_reference', async (_, osis, code) => {
    const res = await app.request(`/v1/passages/${osis}`);

    expect(res.status).toBe(400);
    const { error } = ApiErrorResponse.parse(await res.json());
    expect(error.code).toBe('invalid_reference');
    expect(error.message).toContain(code);
  });
});
