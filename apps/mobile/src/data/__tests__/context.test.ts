import { type ContextEntry, findContextEntry, parseVerseRef } from '../context';

const entry = (osis: string): ContextEntry => ({
  osis,
  about: `About ${osis}`,
  relatedVerses: [],
});

const pack = (...osis: string[]) => ({ contexts: osis.map(entry) });

describe('findContextEntry', () => {
  it('prefers the exact reference over a range that contains it', () => {
    const contexts = pack('PHP.4.4-PHP.4.7', 'PHP.4.6');
    expect(findContextEntry(contexts, 'PHP.4.6')?.osis).toBe('PHP.4.6');
  });

  it('joins a single verse to the range that contains it', () => {
    expect(findContextEntry(pack('PHP.4.6-PHP.4.7'), 'PHP.4.7')?.osis).toBe('PHP.4.6-PHP.4.7');
  });

  it('picks the shortest of several containing ranges, whatever their order', () => {
    expect(findContextEntry(pack('PHP.4.4-PHP.4.6', 'PHP.4.6-PHP.4.7'), 'PHP.4.6')?.osis).toBe(
      'PHP.4.6-PHP.4.7',
    );
    expect(findContextEntry(pack('PHP.4.6-PHP.4.7', 'PHP.4.4-PHP.4.6'), 'PHP.4.6')?.osis).toBe(
      'PHP.4.6-PHP.4.7',
    );
    expect(
      findContextEntry(pack('PSA.34.22-PSA.35.1', 'PSA.34.18-PSA.34.22'), 'PSA.34.22')?.osis,
    ).toBe('PSA.34.18-PSA.34.22');
  });

  it("doesn't match a range to an entry that covers only part of it", () => {
    expect(findContextEntry(pack('PHP.4.6'), 'PHP.4.6-PHP.4.7')).toBeNull();
  });

  it('has no entry without a match, a pack or a valid verse reference', () => {
    expect(findContextEntry(pack('PHP.4.6'), 'PHP.4.8')).toBeNull();
    expect(findContextEntry(null, 'PHP.4.6')).toBeNull();
    expect(findContextEntry(pack('PHP.4.6'), 'nonsense')).toBeNull();
    expect(findContextEntry(pack('PHP.4.6'), 'PHP.4')).toBeNull();
  });
});

describe('parseVerseRef', () => {
  it('accepts verses and ranges only', () => {
    expect(parseVerseRef('PHP.4.6')).not.toBeNull();
    expect(parseVerseRef('PHP.4.6-PHP.4.7')).not.toBeNull();
    expect(parseVerseRef('PHP.4')).toBeNull();
    expect(parseVerseRef('PHP.4.0')).toBeNull();
    expect(parseVerseRef('nonsense')).toBeNull();
  });
});
