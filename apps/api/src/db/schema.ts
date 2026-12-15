// The Postgres schema. apps/api owns it; drizzle-kit generates the migrations in
// ./migrations from this file. The pipeline (`lamp load`) writes the Bible and dataset
// credit tables below and checks their columns before it does, so a column change here
// needs the same change in pipeline/lamp/rows.py or pipeline/lamp/credits.py. See
// "Storage Model" in context/architecture.md.

import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
} from 'drizzle-orm/pg-core';

// --- Bible text (written only by the pipeline) -------------------------------------------

/** BSB, KJV and WEB, with the pinned source each was built from. */
export const translations = pgTable(
  'translations',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    sourceProvider: text('source_provider').notNull(),
    sourceId: text('source_id').notNull(),
    sourceUrl: text('source_url').notNull(),
    sourceSha256: text('source_sha256').notNull(),
  },
  (t) => [check('translations_id_check', sql`${t.id} IN ('BSB', 'KJV', 'WEB')`)],
);

/** The 66-book canon in canonical order, keyed by USFM book code (`PHP`). */
export const books = pgTable(
  'books',
  {
    id: text('id').primaryKey(),
    position: smallint('position').notNull().unique(),
    name: text('name').notNull(),
    testament: text('testament').notNull(),
    chapters: smallint('chapters').notNull(),
  },
  (t) => [
    check('books_position_check', sql`${t.position} BETWEEN 1 AND 66`),
    check('books_testament_check', sql`${t.testament} IN ('OT', 'NT')`),
    check('books_chapters_check', sql`${t.chapters} >= 1`),
  ],
);

/** One chapter of one translation. A Psalm's title lives here, never in verse 1. */
export const chapters = pgTable(
  'chapters',
  {
    translationId: text('translation_id')
      .notNull()
      .references(() => translations.id),
    bookId: text('book_id')
      .notNull()
      .references(() => books.id),
    chapter: smallint('chapter').notNull(),
    osis: text('osis').notNull(),
    verseCount: smallint('verse_count').notNull(),
    superscription: text('superscription'),
  },
  (t) => [
    primaryKey({ columns: [t.translationId, t.bookId, t.chapter] }),
    unique('chapters_translation_osis_unique').on(t.translationId, t.osis),
    check('chapters_chapter_check', sql`${t.chapter} >= 1`),
    check('chapters_verse_count_check', sql`${t.verseCount} >= 1`),
    check('chapters_osis_check', sql`${t.osis} = ${t.bookId} || '.' || ${t.chapter}::text`),
    check('chapters_superscription_check', sql`${t.superscription} <> ''`),
  ],
);

/**
 * One verse of one translation, in KJV versification (31,102 per translation). A verse
 * the translation omits is a row with `omitted` set and no text, never an empty string.
 * Ranges stay within one book, so the primary key's (book, chapter, verse) order serves
 * passage reads.
 */
export const verses = pgTable(
  'verses',
  {
    translationId: text('translation_id').notNull(),
    bookId: text('book_id').notNull(),
    chapter: smallint('chapter').notNull(),
    verse: smallint('verse').notNull(),
    osis: text('osis').notNull(),
    text: text('text'),
    omitted: boolean('omitted').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.translationId, t.bookId, t.chapter, t.verse] }),
    unique('verses_translation_osis_unique').on(t.translationId, t.osis),
    foreignKey({
      name: 'verses_chapter_fk',
      columns: [t.translationId, t.bookId, t.chapter],
      foreignColumns: [chapters.translationId, chapters.bookId, chapters.chapter],
    }),
    check('verses_verse_check', sql`${t.verse} >= 1`),
    check(
      'verses_osis_check',
      sql`${t.osis} = ${t.bookId} || '.' || ${t.chapter}::text || '.' || ${t.verse}::text`,
    ),
    check(
      'verses_text_check',
      // IS NOT NULL is explicit: `NULL <> ''` is NULL, and a CHECK passes on NULL.
      sql`(${t.omitted} AND ${t.text} IS NULL) OR (NOT ${t.omitted} AND ${t.text} IS NOT NULL AND ${t.text} <> '')`,
    ),
  ],
);

// --- Dataset credits (written only by the pipeline) --------------------------------------

/**
 * A credited third-party dataset (Holy Algorithm, CC BY 4.0). `credit` is the line shown
 * to people wherever its data is used. See "Dataset Credits" in context/architecture.md.
 */
export const datasets = pgTable(
  'datasets',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    creator: text('creator').notNull(),
    homepage: text('homepage').notNull(),
    version: text('version').notNull(),
    doi: text('doi').notNull(),
    license: text('license').notNull(),
    licenseUrl: text('license_url').notNull(),
    credit: text('credit').notNull(),
  },
  (t) => [
    check('datasets_id_check', sql`${t.id} ~ '^[a-z][a-z0-9_]*$'`),
    check('datasets_credit_check', sql`${t.credit} <> ''`),
  ],
);

/** One pinned file of a dataset, with the SHA-256 of its bytes. */
export const datasetFiles = pgTable(
  'dataset_files',
  {
    datasetId: text('dataset_id')
      .notNull()
      .references(() => datasets.id),
    name: text('name').notNull(),
    url: text('url').notNull(),
    sha256: text('sha256').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.datasetId, t.name] }),
    check('dataset_files_sha256_check', sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
  ],
);
