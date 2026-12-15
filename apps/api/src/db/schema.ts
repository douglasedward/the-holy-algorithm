// The Postgres schema. apps/api owns it; drizzle-kit generates the migrations in
// ./migrations from this file. The pipeline (`lamp load`) writes the Bible and dataset
// credit tables below and checks their columns before it does, so a column change here
// needs the same change in pipeline/lamp/rows.py or pipeline/lamp/credits.py; `lamp
// draft` writes `drafts` (pipeline/lamp/draft/store.py) and `lamp pack` reads the pack
// tables (pipeline/lamp/pack.py). See "Storage Model" in context/architecture.md.

import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  customType,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const vector1536 = customType<{ data: number[]; driverData: string }>({
  dataType: () => 'vector(1536)',
  fromDriver: (value) =>
    typeof value === 'string'
      ? value
          .slice(1, -1)
          .split(',')
          .map((n) => Number(n))
      : [],
  toDriver: (value) => `[${value.join(',')}]`,
});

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

// --- Curated content (drafted by the pipeline, reviewed in the admin tool) ---------------

/**
 * One drafted content item. The approved rows are the content: there are no separate
 * moment or verse-of-the-day tables. A moment verse is keyed by its OSIS ID within the
 * moment; a verse of the day by its `MM-DD` date within the month. Rejected rows stay, so
 * a redraft never offers them again; the uniqueness rules apply to the rows still live.
 * See "Moments Content and Packs" in context/architecture.md.
 */
export const drafts = pgTable(
  'drafts',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    kind: text('kind').notNull(),
    groupKey: text('group_key').notNull(),
    itemKey: text('item_key').notNull(),
    position: smallint('position').notNull(),
    osis: text('osis').notNull(),
    source: text('source').notNull(),
    rationale: text('rationale').notNull(),
    payload: jsonb('payload'),
    status: text('status').notNull().default('draft'),
    model: text('model').notNull(),
    promptVersion: text('prompt_version').notNull(),
    runId: text('run_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('drafts_live_item_unique')
      .on(t.kind, t.groupKey, t.itemKey)
      .where(sql`${t.status} <> 'rejected'`),
    uniqueIndex('drafts_live_position_unique')
      .on(t.kind, t.groupKey, t.position)
      .where(sql`${t.status} <> 'rejected'`),
    // A verse of the day is used at most once a year.
    uniqueIndex('drafts_live_votd_osis_unique')
      .on(t.osis)
      .where(sql`${t.kind} = 'votd' AND ${t.status} <> 'rejected'`),
    check('drafts_kind_check', sql`${t.kind} IN ('moment_verse', 'votd', 'note', 'context')`),
    check('drafts_status_check', sql`${t.status} IN ('draft', 'approved', 'rejected')`),
    check(
      'drafts_moment_verse_check',
      sql`${t.kind} <> 'moment_verse' OR (${t.groupKey} ~ '^[a-z]+(-[a-z]+)*$' AND ${t.itemKey} = ${t.osis} AND ${t.position} BETWEEN 1 AND 12)`,
    ),
    check(
      'drafts_votd_check',
      sql`${t.kind} <> 'votd' OR (${t.itemKey} ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' AND ${t.groupKey} = left(${t.itemKey}, 2) AND ${t.position} = right(${t.itemKey}, 2)::smallint)`,
    ),
    check(
      'drafts_note_context_check',
      sql`${t.kind} NOT IN ('note', 'context') OR (${t.groupKey} = ${t.itemKey} AND ${t.itemKey} = ${t.osis} AND ${t.position} = 1)`,
    ),
    check('drafts_payload_check', sql`${t.kind} IN ('note', 'context') OR ${t.payload} IS NULL`),
    // A verse or a range of verses; never a chapter. `\\.` reaches Postgres as `\.`.
    check(
      'drafts_osis_check',
      sql`${t.osis} ~ '^[0-9A-Z]{3}\\.[0-9]+\\.[0-9]+(-[0-9A-Z]{3}\\.[0-9]+\\.[0-9]+)?$'`,
    ),
    check('drafts_rationale_check', sql`${t.rationale} <> ''`),
    check('drafts_reviewed_check', sql`(${t.status} = 'draft') = (${t.reviewedAt} IS NULL)`),
  ],
);

// --- Published packs (written only by the publish service) -------------------------------

/**
 * A published pack version. Versions are never modified (invariant 4); at most one is
 * current, and rollback (unit 8) moves that pointer.
 */
export const packVersions = pgTable(
  'pack_versions',
  {
    version: integer('version').primaryKey(),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
    current: boolean('current').notNull().default(false),
  },
  (t) => [
    uniqueIndex('pack_versions_one_current').on(t.current).where(sql`${t.current}`),
    check('pack_versions_version_check', sql`${t.version} >= 1`),
  ],
);

/** One file of a published version: the exact bytes uploaded to Blob, and their hash. */
export const packFiles = pgTable(
  'pack_files',
  {
    version: integer('version')
      .notNull()
      .references(() => packVersions.version),
    name: text('name').notNull(),
    url: text('url').notNull(),
    sha256: text('sha256').notNull(),
    bytes: integer('bytes').notNull(),
    body: text('body').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.version, t.name] }),
    check('pack_files_name_check', sql`${t.name} ~ '^[a-z]+$'`),
    check('pack_files_sha256_check', sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check('pack_files_bytes_check', sql`${t.bytes} = octet_length(${t.body})`),
  ],
);

/** A version reserved for an in-progress publish. Retries advance to a new version. */
export const packReservations = pgTable(
  'pack_reservations',
  {
    version: integer('version').primaryKey(),
    reservedAt: timestamp('reserved_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('pack_reservations_version_check', sql`${t.version} >= 1`)],
);

/** One immutable admin review, edit, publish or rollback event. */
export const adminAuditLog = pgTable(
  'admin_audit_log',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    action: text('action').notNull(),
    targetKind: text('target_kind').notNull(),
    targetId: text('target_id').notNull(),
    details: text('details'),
  },
  (t) => [
    check(
      'admin_audit_action_check',
      sql`${t.action} IN ('approve', 'reject', 'edit', 'publish', 'rollback')`,
    ),
  ],
);

// --- Free-text matching ---------------------------------------------------------------

/** One BSB embedding per OSIS verse, pinned to the model that created it. */
export const verseEmbeddings = pgTable(
  'verse_embeddings',
  {
    osis: text('osis').primaryKey(),
    model: text('model').notNull(),
    embedding: vector1536('embedding').notNull(),
  },
  (t) => [check('verse_embeddings_model_check', sql`${t.model} <> ''`)],
);

/** Server-side aggregate AI metrics; no user text or identifiers. */
export const countersDaily = pgTable(
  'counters_daily',
  {
    date: text('date').notNull(),
    metric: text('metric').notNull(),
    key: text('key').notNull(),
    count: bigint('count', { mode: 'number' }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.date, t.metric, t.key] }),
    check('counters_daily_date_check', sql`${t.date} ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'`),
    check('counters_daily_count_check', sql`${t.count} >= 0`),
  ],
);
