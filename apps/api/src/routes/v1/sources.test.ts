import { SourcesResponse } from '@lamp/shared/schemas';
import { describe, expect, it } from 'vitest';
import { app } from '../../app';
import { TEXT_CACHE_CONTROL } from '../../lib/cache';
import { hasTestDatabase } from '../../test/sample';

describe.skipIf(!hasTestDatabase)('GET /v1/sources', () => {
  it('lists each translation with its pinned source', async () => {
    const res = await app.request('/v1/sources');
    const body = SourcesResponse.parse(await res.json());

    expect(res.status).toBe(200);
    expect(body.translations.map((t) => [t.id, t.source.provider])).toEqual([
      ['BSB', 'helloao'],
      ['KJV', 'helloao'],
      ['WEB', 'helloao'],
    ]);
  });

  it('credits Holy Algorithm with its license and pinned files', async () => {
    const res = await app.request('/v1/sources');
    const [dataset, ...others] = SourcesResponse.parse(await res.json()).datasets;

    expect(others).toEqual([]);
    expect(dataset).toMatchObject({
      id: 'holy_algorithm',
      license: 'CC BY 4.0',
      credit: 'Topic data: Holy Algorithm (holyalgorithm.app), CC BY 4.0',
    });
    expect(dataset?.files.map((f) => f.name).sort()).toEqual([
      'devotionals.csv',
      'topic_verses.csv',
      'topics.csv',
      'verse_meanings.csv',
    ]);
  });

  it('is cached like the text, with a 304', async () => {
    const first = await app.request('/v1/sources');
    const second = await app.request('/v1/sources', {
      headers: { 'If-None-Match': first.headers.get('etag') ?? '' },
    });

    expect(first.headers.get('cache-control')).toBe(TEXT_CACHE_CONTROL);
    expect(second.status).toBe(304);
  });
});
