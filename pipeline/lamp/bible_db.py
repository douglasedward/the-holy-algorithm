"""`lamp build-bible-db`: the read-only SQLite Bible bundled in the app.

It holds the same rows as the Postgres Bible tables (lamp.rows), in STRICT tables with
the same column names, so the app reads the same text the API serves. `PRAGMA
user_version` carries SCHEMA_VERSION; bump it when the tables change, so the app can tell
which shape it has.

The file is built in a temporary file next to the target and moved into place, so a failed
run never leaves a half-written Bible. The same rows built with the same SQLite library
give the same bytes: the inserts run in a fixed order, nothing time-dependent is stored,
and the file is vacuumed. (SQLite records its library version in the file header, so a
different SQLite release can change the bytes, not the content.)
"""

import os
import sqlite3
from pathlib import Path

from lamp.rows import TABLES, BibleRows, values

SCHEMA_VERSION = 1

# Mirrors apps/api/src/db/schema.ts, in SQLite's types. Passage reads use the primary
# key's (book, chapter, verse) order; a range never leaves its book.
SCHEMA = """
CREATE TABLE translations (
  id TEXT PRIMARY KEY CHECK (id IN ('BSB', 'KJV', 'WEB')),
  name TEXT NOT NULL,
  source_provider TEXT NOT NULL,
  source_id TEXT NOT NULL,
  source_url TEXT NOT NULL,
  source_sha256 TEXT NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE books (
  id TEXT PRIMARY KEY,
  position INTEGER NOT NULL UNIQUE CHECK (position BETWEEN 1 AND 66),
  name TEXT NOT NULL,
  testament TEXT NOT NULL CHECK (testament IN ('OT', 'NT')),
  chapters INTEGER NOT NULL CHECK (chapters >= 1)
) STRICT, WITHOUT ROWID;

CREATE TABLE chapters (
  translation_id TEXT NOT NULL REFERENCES translations (id),
  book_id TEXT NOT NULL REFERENCES books (id),
  chapter INTEGER NOT NULL CHECK (chapter >= 1),
  osis TEXT NOT NULL CHECK (osis = book_id || '.' || chapter),
  verse_count INTEGER NOT NULL CHECK (verse_count >= 1),
  superscription TEXT CHECK (superscription <> ''),
  PRIMARY KEY (translation_id, book_id, chapter),
  UNIQUE (translation_id, osis)
) STRICT, WITHOUT ROWID;

CREATE TABLE verses (
  translation_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  chapter INTEGER NOT NULL,
  verse INTEGER NOT NULL CHECK (verse >= 1),
  osis TEXT NOT NULL CHECK (osis = book_id || '.' || chapter || '.' || verse),
  text TEXT,
  omitted INTEGER NOT NULL CHECK (omitted IN (0, 1)),
  PRIMARY KEY (translation_id, book_id, chapter, verse),
  UNIQUE (translation_id, osis),
  FOREIGN KEY (translation_id, book_id, chapter)
    REFERENCES chapters (translation_id, book_id, chapter),
  CHECK ((omitted = 1 AND text IS NULL) OR (omitted = 0 AND text IS NOT NULL AND text <> ''))
) STRICT, WITHOUT ROWID;
"""


class BibleDbError(Exception):
    pass


def _insert(con: sqlite3.Connection, rows: BibleRows) -> None:
    for table in TABLES:
        columns = ", ".join(table.columns)
        marks = ", ".join("?" for _ in table.columns)
        con.executemany(
            f"INSERT INTO {table.name} ({columns}) VALUES ({marks})",
            (values(table, row) for row in rows.table(table.name)),
        )


def build_bible_db(rows: BibleRows, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(f"{path.name}.partial")
    partial.unlink(missing_ok=True)
    con = sqlite3.connect(partial)
    try:
        con.execute("PRAGMA page_size = 4096")
        con.execute("PRAGMA foreign_keys = ON")
        con.executescript(SCHEMA)
        with con:
            _insert(con, rows)
        problems = con.execute("PRAGMA foreign_key_check").fetchall()
        if problems:
            raise BibleDbError(f"foreign key violations: {problems[:5]}")
        con.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        con.execute("VACUUM")
    except (sqlite3.Error, BibleDbError) as error:
        con.close()
        partial.unlink(missing_ok=True)
        if isinstance(error, BibleDbError):
            raise
        raise BibleDbError(f"SQLite: {error}") from error
    con.close()
    os.replace(partial, path)
