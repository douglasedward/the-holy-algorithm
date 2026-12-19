import type { SQLiteDatabase } from 'expo-sqlite';
import { getSampleBibleChapter, getSampleBibleVerse } from '../../testing/bibleFixture';
import { getChapter, getChapters, getPassage, listBooks } from '../bible';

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
    const chapter = getSampleBibleChapter('PSA.34');
    const verses = ['PSA.34.18', 'PSA.34.19'].map((osis) => {
      const verse = getSampleBibleVerse(osis);
      return {
        osis: verse.osis,
        verse: verse.verse,
        text: verse.text,
        omitted: Number(verse.omitted),
      };
    });
    const db = {
      getFirstSync: jest.fn(() => ({
        osis: chapter.osis,
        book_id: chapter.book_id,
        chapter: chapter.chapter,
        verse_count: chapter.verse_count,
        superscription: chapter.superscription,
      })),
      getAllSync: jest.fn(() => verses),
    } as unknown as SQLiteDatabase;

    expect(getChapter(db, 'BSB', 'PSA', 34)).toEqual({
      osis: 'PSA.34',
      reference: 'Psalm 34',
      bookId: 'PSA',
      chapter: 34,
      verseCount: chapter.verse_count,
      superscription: chapter.superscription,
      verses: [
        {
          osis: 'PSA.34.18',
          reference: 'Psalm 34:18',
          verse: 18,
          text: getSampleBibleVerse('PSA.34.18').text,
          omitted: false,
        },
        {
          osis: 'PSA.34.19',
          reference: 'Psalm 34:19',
          verse: 19,
          text: getSampleBibleVerse('PSA.34.19').text,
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

  it('reads a verse range from the selected translation in canonical order', () => {
    const rows = ['PSA.34.22', 'PSA.35.1'].map((osis) => {
      const verse = getSampleBibleVerse(osis);
      return {
        osis: verse.osis,
        chapter: verse.chapter,
        verse: verse.verse,
        text: verse.text,
        omitted: Number(verse.omitted),
      };
    });
    const db = {
      getAllSync: jest.fn(() => rows),
    } as unknown as SQLiteDatabase;

    expect(getPassage(db, 'BSB', 'PSA.34.22-PSA.35.1')).toEqual({
      osis: 'PSA.34.22-PSA.35.1',
      reference: 'Psalm 34:22–35:1',
      verses: [
        {
          osis: 'PSA.34.22',
          reference: 'Psalm 34:22',
          verse: 22,
          text: getSampleBibleVerse('PSA.34.22').text,
          omitted: false,
        },
        {
          osis: 'PSA.35.1',
          reference: 'Psalm 35:1',
          verse: 1,
          text: getSampleBibleVerse('PSA.35.1').text,
          omitted: false,
        },
      ],
    });
    expect(db.getAllSync).toHaveBeenCalledWith(
      expect.stringContaining('ORDER BY chapter, verse'),
      'BSB',
      'PSA',
      34,
      34,
      22,
      35,
      35,
      1,
    );
  });

  it('rejects a chapter reference when reading a passage from a verse pack', () => {
    const db = { getAllSync: jest.fn() } as unknown as SQLiteDatabase;

    expect(() => getPassage(db, 'BSB', 'PHP.4')).toThrow('Expected a verse or verse range');
    expect(db.getAllSync).not.toHaveBeenCalled();
  });

  it('reads every chapter a reference touches', () => {
    const db = {
      getFirstSync: jest.fn(
        (_sql: string, _translation: string, book: string, chapter: number) => ({
          osis: `${book}.${chapter}`,
          book_id: book,
          chapter,
          verse_count: 0,
          superscription: null,
        }),
      ),
      getAllSync: jest.fn(() => []),
    } as unknown as SQLiteDatabase;
    const read = (osis: string) => getChapters(db, 'BSB', osis).map((chapter) => chapter.osis);

    expect(read('PSA.34.18')).toEqual(['PSA.34']);
    expect(read('PSA.34.22-PSA.35.1')).toEqual(['PSA.34', 'PSA.35']);
  });
});
