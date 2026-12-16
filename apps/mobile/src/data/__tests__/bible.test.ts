import type { SQLiteDatabase } from 'expo-sqlite';

import { getChapter, listBooks } from '../bible';

describe('Bible data', () => {
  it('filters and lists books within a testament', () => {
    const db = {
      getAllSync: jest.fn(() => [
        { id: 'GEN', position: 1, name: 'Genesis', testament: 'OT', chapters: 50 },
        { id: 'EXO', position: 2, name: 'Exodus', testament: 'OT', chapters: 40 },
      ]),
    } as unknown as SQLiteDatabase;

    expect(listBooks(db, 'OT', 'exo').map((book) => book.id)).toEqual(['EXO']);
  });

  it('maps chapter references, superscriptions, and verse references', () => {
    const db = {
      getFirstSync: jest.fn(() => ({
        osis: 'PSA.34',
        book_id: 'PSA',
        chapter: 34,
        verse_count: 22,
        superscription:
          'Of David, when he pretended to be insane before Abimelech, so that the king drove him away.',
      })),
      getAllSync: jest.fn(() => [
        {
          osis: 'PSA.34.18',
          verse: 18,
          text: 'The LORD is near to the brokenhearted; He saves the contrite in spirit.',
          omitted: 0,
        },
        {
          osis: 'PSA.34.19',
          verse: 19,
          text: 'Many are the afflictions of the righteous, but the LORD delivers him from them all.',
          omitted: 0,
        },
      ]),
    } as unknown as SQLiteDatabase;

    expect(getChapter(db, 'BSB', 'PSA', 34)).toEqual({
      osis: 'PSA.34',
      reference: 'Psalm 34',
      bookId: 'PSA',
      chapter: 34,
      verseCount: 22,
      superscription:
        'Of David, when he pretended to be insane before Abimelech, so that the king drove him away.',
      verses: [
        {
          osis: 'PSA.34.18',
          reference: 'Psalm 34:18',
          verse: 18,
          text: 'The LORD is near to the brokenhearted; He saves the contrite in spirit.',
          omitted: false,
        },
        {
          osis: 'PSA.34.19',
          reference: 'Psalm 34:19',
          verse: 19,
          text: 'Many are the afflictions of the righteous, but the LORD delivers him from them all.',
          omitted: false,
        },
      ],
    });
  });

  it('marks a source-omitted BSB verse', () => {
    const db = {
      getFirstSync: jest.fn(() => ({
        osis: 'ACT.8',
        book_id: 'ACT',
        chapter: 8,
        verse_count: 40,
        superscription: null,
      })),
      getAllSync: jest.fn(() => [{ osis: 'ACT.8.37', verse: 37, text: null, omitted: 1 }]),
    } as unknown as SQLiteDatabase;

    expect(getChapter(db, 'BSB', 'ACT', 8)?.verses).toEqual([
      {
        osis: 'ACT.8.37',
        reference: 'Acts 8:37',
        verse: 37,
        text: null,
        omitted: true,
      },
    ]);
  });
});
