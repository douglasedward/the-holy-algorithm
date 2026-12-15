import { describe, expect, it } from 'vitest';
import { MOMENTS } from '../moments';
import {
  HelplinesPack,
  MomentsPack,
  PackManifest,
  SourcesPack,
  VerseOsis,
  VOTD_DATES,
  VotdPack,
} from '.';

// Twelve distinct verse IDs. These are references only; packs never carry verse text.
const twelve = Array.from({ length: 12 }, (_, i) => `PSA.119.${i + 1}`);
const moments = MOMENTS.map((m) => ({ id: m.id, label: m.label, verses: twelve }));
const momentsPack = { format: 1, sources: ['holy_algorithm'], moments };

describe('VerseOsis', () => {
  it('takes a canonical verse or verse range', () => {
    expect(VerseOsis.safeParse('PHP.4.6').success).toBe(true);
    expect(VerseOsis.safeParse('PHP.4.6-PHP.4.7').success).toBe(true);
    expect(VerseOsis.safeParse('PSA.34.22-PSA.35.1').success).toBe(true);
  });

  it('rejects chapters, display strings and non-canonical IDs', () => {
    for (const bad of ['PHP.4', 'Philippians 4:6', 'php.4.6', 'PHP.04.6', 'PHP.4.0', 'X']) {
      expect(VerseOsis.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe('MomentsPack', () => {
  it('takes the 10 moments in chip order with 12 verses each', () => {
    expect(MomentsPack.safeParse(momentsPack).success).toBe(true);
  });

  it('rejects a missing or reordered moment', () => {
    expect(MomentsPack.safeParse({ ...momentsPack, moments: moments.slice(1) }).success).toBe(
      false,
    );
    const swapped = [moments[1], moments[0], ...moments.slice(2)];
    expect(MomentsPack.safeParse({ ...momentsPack, moments: swapped }).success).toBe(false);
  });

  it('rejects comma-like array compression attacks', () => {
    const compressed = moments.map((m, i) =>
      i === 0 ? { ...m, label: MOMENTS.map((entry) => entry.label).join(',') } : m,
    );
    expect(MomentsPack.safeParse({ ...momentsPack, moments: compressed }).success).toBe(false);
  });

  it('rejects a list of the wrong size or with a repeat', () => {
    const short = moments.map((m) => ({ ...m, verses: twelve.slice(1) }));
    expect(MomentsPack.safeParse({ ...momentsPack, moments: short }).success).toBe(false);
    const repeat = moments.map((m) => ({ ...m, verses: [...twelve.slice(1), 'PSA.119.2'] }));
    expect(MomentsPack.safeParse({ ...momentsPack, moments: repeat }).success).toBe(false);
  });

  it('needs the credited sources', () => {
    expect(MomentsPack.safeParse({ ...momentsPack, sources: [] }).success).toBe(false);
  });
});

describe('VotdPack', () => {
  const days = VOTD_DATES.map((date, i) => ({ date, osis: `PSA.119.${i + 1}` }));
  const pack = { format: 1, sources: ['holy_algorithm'], days };

  it('has the 365 dates of a common year', () => {
    expect(VOTD_DATES).toHaveLength(365);
    expect(VOTD_DATES[0]).toBe('01-01');
    expect(VOTD_DATES).toContain('02-28');
    expect(VOTD_DATES).not.toContain('02-29');
    expect(VOTD_DATES.at(-1)).toBe('12-31');
  });

  it('takes one distinct verse per date, in order', () => {
    expect(VotdPack.safeParse(pack).success).toBe(true);
  });

  it('rejects a missing date, a repeated verse or the wrong order', () => {
    expect(VotdPack.safeParse({ ...pack, days: days.slice(1) }).success).toBe(false);
    const repeat = days.map((d, i) => (i === 1 ? { ...d, osis: 'PSA.119.1' } : d));
    expect(VotdPack.safeParse({ ...pack, days: repeat }).success).toBe(false);
    expect(VotdPack.safeParse({ ...pack, days: [...days].reverse() }).success).toBe(false);
  });

  it('rejects compressed date arrays', () => {
    const compressed = [{ date: VOTD_DATES.join(','), osis: 'PSA.119.1' }];
    expect(VotdPack.safeParse({ ...pack, days: compressed }).success).toBe(false);
  });
});

describe('HelplinesPack', () => {
  const us = {
    region: 'US',
    name: '988 Suicide & Crisis Lifeline',
    call: '988',
    text: '988',
    url: 'https://988lifeline.org',
    source: 'https://988lifeline.org',
  };
  const fallback = { name: 'Find a helpline', url: 'https://findahelpline.com' };

  it('takes a region with a line, and the fallback', () => {
    expect(HelplinesPack.safeParse({ format: 1, regions: [us], fallback }).success).toBe(true);
  });

  it('rejects a line with no way to reach it, or a repeated region', () => {
    const { call: _c, text: _t, ...none } = us;
    expect(HelplinesPack.safeParse({ format: 1, regions: [none], fallback }).success).toBe(false);
    expect(HelplinesPack.safeParse({ format: 1, regions: [us, us], fallback }).success).toBe(false);
  });
});

describe('SourcesPack', () => {
  it('needs at least one credited dataset', () => {
    const translations = [{ id: 'BSB', name: 'Berean Standard Bible' }];
    expect(SourcesPack.safeParse({ format: 1, translations, datasets: [] }).success).toBe(false);
  });
});

describe('PackManifest', () => {
  const file = (name: string) => ({
    name,
    url: `https://example.com/packs/1/${name}.json`,
    sha256: 'a'.repeat(64),
    bytes: 10,
  });
  const manifest = {
    version: 1,
    publishedAt: '2026-12-15T10:00:00.000Z',
    files: ['moments', 'votd', 'helplines', 'sources', 'notes', 'context'].map(file),
  };

  it('lists every pack file, in order', () => {
    expect(PackManifest.safeParse(manifest).success).toBe(true);
    expect(PackManifest.safeParse({ ...manifest, files: manifest.files.slice(1) }).success).toBe(
      false,
    );
    expect(
      PackManifest.safeParse({
        ...manifest,
        files: manifest.files.slice(0, 4),
      }).success,
    ).toBe(true);
    expect(
      PackManifest.safeParse({
        ...manifest,
        files: [manifest.files[1], manifest.files[0], ...manifest.files.slice(2)],
      }).success,
    ).toBe(false);
  });
});
