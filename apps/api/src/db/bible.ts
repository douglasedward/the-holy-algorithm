// Reads of the Bible and credit tables. The only SQL the read routes run.
import type { Translation } from '@lamp/shared/schemas';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db, Queryable } from './client';
import { chapters, datasetFiles, datasets, translations, verses } from './schema';

export interface ChapterRow {
  chapter: number;
  osis: string;
  verseCount: number;
  superscription: string | null;
}

export interface VerseRow {
  chapter: number;
  verse: number;
  osis: string;
  text: string | null;
  omitted: boolean;
}

/** A book's chapters `from`..`to` in one translation, in order. */
export function findChapters(
  db: Db,
  translation: Translation,
  book: string,
  from: number,
  to: number,
): Promise<ChapterRow[]> {
  return db
    .select({
      chapter: chapters.chapter,
      osis: chapters.osis,
      verseCount: chapters.verseCount,
      superscription: chapters.superscription,
    })
    .from(chapters)
    .where(
      and(
        eq(chapters.translationId, translation),
        eq(chapters.bookId, book),
        sql`${chapters.chapter} BETWEEN ${from} AND ${to}`,
      ),
    )
    .orderBy(asc(chapters.chapter));
}

/**
 * A book's verses from `start` to `end` (chapter, verse) inclusive, in order: one range
 * on the primary key, across chapters too.
 */
export function findVerses(
  db: Db,
  translation: Translation,
  book: string,
  start: { chapter: number; verse: number },
  end: { chapter: number; verse: number },
): Promise<VerseRow[]> {
  return db
    .select({
      chapter: verses.chapter,
      verse: verses.verse,
      osis: verses.osis,
      text: verses.text,
      omitted: verses.omitted,
    })
    .from(verses)
    .where(
      and(
        eq(verses.translationId, translation),
        eq(verses.bookId, book),
        sql`(${verses.chapter}, ${verses.verse}) >= (${start.chapter}, ${start.verse})`,
        sql`(${verses.chapter}, ${verses.verse}) <= (${end.chapter}, ${end.verse})`,
      ),
    )
    .orderBy(asc(verses.chapter), asc(verses.verse));
}

export function findTranslations(db: Queryable) {
  return db.select().from(translations).orderBy(asc(translations.id));
}

export function findDatasets(db: Queryable) {
  return db.select().from(datasets).orderBy(asc(datasets.id));
}

export function findDatasetFiles(db: Db) {
  return db
    .select()
    .from(datasetFiles)
    .orderBy(asc(datasetFiles.datasetId), asc(datasetFiles.name));
}
