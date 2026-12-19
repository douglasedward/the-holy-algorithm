import { formatReference, parseOsis } from '@lamp/shared/refs';
import type { Translation } from '@lamp/shared/schemas';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo } from 'react';

export type Testament = 'OT' | 'NT';

export type BibleBook = {
  id: string;
  position: number;
  name: string;
  testament: Testament;
  chapters: number;
};

export type BibleVerse = {
  osis: string;
  reference: string;
  verse: number;
  text: string | null;
  omitted: boolean;
};

export type BibleChapter = {
  osis: string;
  reference: string;
  bookId: string;
  chapter: number;
  verseCount: number;
  superscription: string | null;
  verses: BibleVerse[];
};

export type BiblePassage = {
  osis: string;
  reference: string;
  verses: BibleVerse[];
};

type BookRow = {
  id: string;
  position: number;
  name: string;
  testament: Testament;
  chapters: number;
};

type ChapterRow = {
  osis: string;
  book_id: string;
  chapter: number;
  verse_count: number;
  superscription: string | null;
};

type VerseRow = {
  osis: string;
  verse: number;
  chapter?: number;
  text: string | null;
  omitted: number;
};

export function listBooks(db: SQLiteDatabase, testament: Testament, search = ''): BibleBook[] {
  const normalizedSearch = search.trim().toLowerCase();
  const rows = db.getAllSync<BookRow>(
    `SELECT id, position, name, testament, chapters
     FROM books
     WHERE testament = ?
     ORDER BY position`,
    testament,
  );

  return rows
    .filter((book) => {
      if (!normalizedSearch) return true;
      return (
        book.name.toLowerCase().includes(normalizedSearch) ||
        book.id.toLowerCase().includes(normalizedSearch)
      );
    })
    .map((book) => ({ ...book }));
}

export function getBook(db: SQLiteDatabase, bookId: string): BibleBook | null {
  const book = db.getFirstSync<BookRow>(
    `SELECT id, position, name, testament, chapters
     FROM books
     WHERE id = ?`,
    bookId,
  );
  return book ? { ...book } : null;
}

export function getChapter(
  db: SQLiteDatabase,
  translation: Translation,
  bookId: string,
  chapterNumber: number,
): BibleChapter | null {
  const chapter = db.getFirstSync<ChapterRow>(
    `SELECT osis, book_id, chapter, verse_count, superscription
     FROM chapters
     WHERE translation_id = ? AND book_id = ? AND chapter = ?`,
    translation,
    bookId,
    chapterNumber,
  );

  if (!chapter) return null;

  const verses = db.getAllSync<VerseRow>(
    `SELECT osis, verse, text, omitted
     FROM verses
     WHERE translation_id = ? AND book_id = ? AND chapter = ?
     ORDER BY verse`,
    translation,
    bookId,
    chapterNumber,
  );

  return {
    osis: chapter.osis,
    reference: formatReference(parseOsis(chapter.osis)),
    bookId: chapter.book_id,
    chapter: chapter.chapter,
    verseCount: chapter.verse_count,
    superscription: chapter.superscription,
    verses: verses.map((verse) => ({
      osis: verse.osis,
      reference: formatReference(parseOsis(verse.osis)),
      verse: verse.verse,
      text: verse.text,
      omitted: verse.omitted === 1,
    })),
  };
}

/** Every chapter a reference touches, whole and in order. */
export function getChapters(
  db: SQLiteDatabase,
  translation: Translation,
  osis: string,
): BibleChapter[] {
  const ref = parseOsis(osis);
  const chapters: BibleChapter[] = [];
  for (let number = ref.start.chapter; number <= ref.end.chapter; number += 1) {
    const chapter = getChapter(db, translation, ref.book, number);
    if (chapter) chapters.push(chapter);
  }
  return chapters;
}

export function getPassage(
  db: SQLiteDatabase,
  translation: Translation,
  osis: string,
): BiblePassage {
  const ref = parseOsis(osis);
  if (ref.start.verse === null || ref.end.verse === null) {
    throw new Error('Expected a verse or verse range');
  }

  const rows = db.getAllSync<VerseRow>(
    `SELECT osis, chapter, verse, text, omitted
     FROM verses
     WHERE translation_id = ? AND book_id = ?
       AND (chapter > ? OR (chapter = ? AND verse >= ?))
       AND (chapter < ? OR (chapter = ? AND verse <= ?))
     ORDER BY chapter, verse`,
    translation,
    ref.book,
    ref.start.chapter,
    ref.start.chapter,
    ref.start.verse,
    ref.end.chapter,
    ref.end.chapter,
    ref.end.verse,
  );

  return {
    osis,
    reference: formatReference(ref),
    verses: rows.map((verse) => ({
      osis: verse.osis,
      reference: formatReference(parseOsis(verse.osis)),
      verse: verse.verse,
      text: verse.text,
      omitted: verse.omitted === 1,
    })),
  };
}

export function useBibleBooks(testament: Testament, search = ''): BibleBook[] {
  const db = useSQLiteContext();
  return useMemo(() => listBooks(db, testament, search), [db, testament, search]);
}

export function useBibleBook(bookId: string): BibleBook | null {
  const db = useSQLiteContext();
  return useMemo(() => getBook(db, bookId), [db, bookId]);
}

export function useBibleChapter(
  translation: Translation,
  bookId: string,
  chapterNumber: number,
): BibleChapter | null {
  const db = useSQLiteContext();
  return useMemo(
    () => getChapter(db, translation, bookId, chapterNumber),
    [db, translation, bookId, chapterNumber],
  );
}

export function useBibleChapters(translation: Translation, osis: string | null): BibleChapter[] {
  const db = useSQLiteContext();
  return useMemo(() => (osis ? getChapters(db, translation, osis) : []), [db, translation, osis]);
}

export function useBiblePassage(
  translation: Translation,
  osis: string | null,
): BiblePassage | null {
  const db = useSQLiteContext();
  return useMemo(() => (osis ? getPassage(db, translation, osis) : null), [db, translation, osis]);
}

export function useBiblePassages(
  translation: Translation,
  osisIds: readonly string[],
): BiblePassage[] {
  const db = useSQLiteContext();
  return useMemo(
    () => osisIds.map((osis) => getPassage(db, translation, osis)),
    [db, osisIds, translation],
  );
}
