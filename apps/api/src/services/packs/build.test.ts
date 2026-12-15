import { MOMENTS } from '@lamp/shared/moments';
import { PACK_SCHEMAS, type PackName } from '@lamp/shared/schemas';
import { describe, expect, it } from 'vitest';
import { HELPLINES } from '../../content/helplines';
import { sampleMomentVerses, sampleVotd } from '../../test/content';
import { buildPacks, type PackContent, PublishError } from './build';

const credit = {
  id: 'holy_algorithm',
  title: 'Holy Algorithm Topic Index',
  creator: 'Holy Algorithm',
  homepage: 'https://holyalgorithm.app',
  version: '1.0',
  doi: '10.5281/zenodo.25138091',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  credit: 'Topic data: Holy Algorithm (holyalgorithm.app), CC BY 4.0',
};

const content: PackContent = {
  momentVerses: sampleMomentVerses,
  votd: sampleVotd,
  notes: [],
  contexts: [],
  translations: [
    { id: 'BSB', name: 'Berean Standard Bible' },
    { id: 'KJV', name: 'King James Version' },
    { id: 'WEB', name: 'World English Bible' },
  ],
  datasets: [credit],
  helplines: HELPLINES,
};

function problems(c: PackContent): string[] {
  try {
    buildPacks(c);
  } catch (error) {
    if (error instanceof PublishError) return error.problems;
    throw error;
  }
  return [];
}

describe('buildPacks', () => {
  it('builds every file, in manifest order, each valid against its schema', () => {
    const files = buildPacks(content);
    expect(files.map((f) => f.name)).toEqual([
      'moments',
      'votd',
      'helplines',
      'sources',
      'notes',
      'context',
    ]);
    for (const file of files) {
      expect(file.body.endsWith('}\n')).toBe(true);
      expect(PACK_SCHEMAS[file.name as PackName].safeParse(JSON.parse(file.body)).success).toBe(
        true,
      );
    }
  });

  it('gives the same bytes for the same content', () => {
    expect(buildPacks(content)).toEqual(buildPacks(structuredClone(content)));
  });

  it('keeps each moment in chip order with its verses in position order', () => {
    const moments = JSON.parse(buildPacks(content)[0]?.body ?? '');
    expect(moments.moments.map((m: { id: string }) => m.id)).toEqual(MOMENTS.map((m) => m.id));
    const anxious = sampleMomentVerses.filter((r) => r.groupKey === 'anxious');
    expect(moments.moments[0].verses).toEqual(anxious.map((r) => r.osis));
    expect(moments.sources).toEqual(['holy_algorithm']);
  });

  it('credits the dataset, without its files, in sources.json', () => {
    const sources = JSON.parse(buildPacks(content)[3]?.body ?? '');
    expect(sources.datasets).toEqual([credit]);
  });

  it('builds note and context packs from approved payloads', () => {
    const withCopy = {
      ...content,
      notes: [
        {
          groupKey: 'PHP.4.6',
          itemKey: 'PHP.4.6',
          position: 1,
          osis: 'PHP.4.6',
          payload: { note: 'A short note.' },
        },
      ],
      contexts: [
        {
          groupKey: 'PHP.4.6',
          itemKey: 'PHP.4.6',
          position: 1,
          osis: 'PHP.4.6',
          payload: {
            about: 'Paul wrote to the Philippians.',
            didYouKnow: 'Philippi was a Roman colony.',
            relatedVerses: ['PSA.34.18'],
          },
        },
      ],
    };
    const files = buildPacks(withCopy);
    expect(JSON.parse(files[4]?.body ?? '')).toMatchObject({
      notes: [{ osis: 'PHP.4.6', note: 'A short note.' }],
    });
    expect(JSON.parse(files[5]?.body ?? '')).toMatchObject({
      contexts: [{ osis: 'PHP.4.6', about: 'Paul wrote to the Philippians.' }],
    });
  });

  it('refuses a moment without 12 approved verses', () => {
    const momentVerses = sampleMomentVerses.filter(
      (r) => !(r.groupKey === 'tired' && r.position > 9),
    );
    expect(problems({ ...content, momentVerses })).toEqual([
      'tired has 9 approved verses, needs 12',
    ]);
  });

  it('refuses missing verse-of-the-day dates, listing a few', () => {
    const votd = sampleVotd.filter((r) => r.groupKey !== '03');
    expect(problems({ ...content, votd })).toEqual([
      'no approved verse of the day for 03-01, 03-02, 03-03, 03-04, 03-05 and 26 more',
    ]);
  });

  it('refuses rows for an unknown moment, and a missing credit', () => {
    const extra = { groupKey: 'sad', itemKey: 'PSA.23.1', position: 1, osis: 'PSA.23.1' };
    expect(
      problems({ ...content, momentVerses: [...sampleMomentVerses, extra], datasets: [] }),
    ).toEqual(["the holy_algorithm credit isn't loaded (run lamp load)", "sad isn't a moment"]);
  });

  it('refuses a verse of the day used twice', () => {
    const votd = sampleVotd.map((r, i) =>
      i === 1 ? { ...r, osis: sampleVotd[0]?.osis ?? '' } : r,
    );
    expect(problems({ ...content, votd })).toEqual(['votd.json: a verse of the day appears twice']);
  });
});
