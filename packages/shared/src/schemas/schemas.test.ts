import { describe, expect, it } from 'vitest';
import { PassageChapter, TranslationQuery, VerseResponse } from '.';

const label = { osis: 'ACT.8.37', reference: 'Acts 8:37', translation: 'BSB' };

describe('VerseResponse', () => {
  it('takes a verse with text, or one marked omitted', () => {
    expect(VerseResponse.safeParse({ ...label, text: 'x' }).success).toBe(true);
    expect(VerseResponse.safeParse({ ...label, omitted: true }).success).toBe(true);
  });

  it('never takes an empty quote, or text and omitted together', () => {
    expect(VerseResponse.safeParse({ ...label, text: '' }).success).toBe(false);
    expect(VerseResponse.safeParse({ ...label, text: 'x', omitted: true }).success).toBe(false);
    expect(VerseResponse.safeParse({ ...label, omitted: false }).success).toBe(false);
  });

  it('needs the reference and translation labels', () => {
    expect(VerseResponse.safeParse({ osis: 'ACT.8.37', text: 'x' }).success).toBe(false);
  });
});

describe('PassageChapter', () => {
  it('takes no empty superscription', () => {
    const verses = [{ osis: 'PSA.34.1', omitted: true }];
    expect(PassageChapter.safeParse({ osis: 'PSA.34', verses }).success).toBe(true);
    expect(PassageChapter.safeParse({ osis: 'PSA.34', superscription: '', verses }).success).toBe(
      false,
    );
  });
});

describe('TranslationQuery', () => {
  it('defaults to BSB and takes only BSB, KJV or WEB', () => {
    expect(TranslationQuery.parse({})).toEqual({ translation: 'BSB' });
    expect(TranslationQuery.parse({ translation: 'WEB' })).toEqual({ translation: 'WEB' });
    expect(TranslationQuery.safeParse({ translation: 'ASV' }).success).toBe(false);
    expect(TranslationQuery.safeParse({ translation: 'bsb' }).success).toBe(false);
  });
});
