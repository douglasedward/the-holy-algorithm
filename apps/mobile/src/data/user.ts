import type { Translation } from '@lamp/shared/schemas';
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';

let userDatabase: SQLiteDatabase | null = null;

export function getUserDatabase(): SQLiteDatabase {
  if (userDatabase) return userDatabase;

  const db = openDatabaseSync('lamp.db');
  db.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY
    );
    CREATE TABLE IF NOT EXISTS saved_verses (
      osis TEXT PRIMARY KEY,
      translation TEXT NOT NULL CHECK (translation IN ('BSB', 'KJV', 'WEB')),
      moment_id TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS verse_notes (
      osis TEXT PRIMARY KEY,
      note TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    INSERT OR IGNORE INTO schema_version (version) VALUES (1);
  `);
  userDatabase = db;
  return db;
}

export type SavedVerse = {
  osis: string;
  translation: Translation;
  momentId: string | null;
  createdAt: number;
};

export function getSavedVerse(db: SQLiteDatabase, osis: string): SavedVerse | null {
  const row = db.getFirstSync<{
    osis: string;
    translation: Translation;
    moment_id: string | null;
    created_at: number;
  }>(
    `SELECT osis, translation, moment_id, created_at
     FROM saved_verses
     WHERE osis = ?`,
    osis,
  );

  return row
    ? {
        osis: row.osis,
        translation: row.translation,
        momentId: row.moment_id,
        createdAt: row.created_at,
      }
    : null;
}

export function saveVerse(
  db: SQLiteDatabase,
  osis: string,
  translation: Translation,
  momentId: string | null = null,
): void {
  db.runSync(
    `INSERT INTO saved_verses (osis, translation, moment_id, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(osis) DO UPDATE SET
       translation = excluded.translation,
       moment_id = COALESCE(excluded.moment_id, saved_verses.moment_id)`,
    osis,
    translation,
    momentId,
    Date.now(),
  );
}

export function removeSavedVerse(db: SQLiteDatabase, osis: string): void {
  db.runSync('DELETE FROM saved_verses WHERE osis = ?', osis);
}

export function getVerseNote(db: SQLiteDatabase, osis: string): string | null {
  const row = db.getFirstSync<{ note: string }>(
    `SELECT note FROM verse_notes WHERE osis = ?`,
    osis,
  );
  return row?.note ?? null;
}

export function setVerseNote(db: SQLiteDatabase, osis: string, note: string): void {
  const trimmed = note.trim();
  if (!trimmed) {
    db.runSync('DELETE FROM verse_notes WHERE osis = ?', osis);
    return;
  }

  db.runSync(
    `INSERT INTO verse_notes (osis, note, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(osis) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at`,
    osis,
    trimmed,
    Date.now(),
  );
}

export function useSavedVerse(
  osis: string,
  translation: Translation,
  momentId: string | null = null,
): {
  saved: boolean;
  toggleSaved: () => boolean;
} {
  const db = getUserDatabase();
  const [saved, setSaved] = useState(() => getSavedVerse(db, osis) !== null);

  useEffect(() => {
    setSaved(getSavedVerse(db, osis) !== null);
  }, [db, osis]);

  const toggleSaved = useCallback(() => {
    if (saved) {
      removeSavedVerse(db, osis);
      setSaved(false);
      return false;
    }

    saveVerse(db, osis, translation, momentId);
    setSaved(true);
    return true;
  }, [db, momentId, osis, saved, translation]);

  return { saved, toggleSaved };
}

export function useVerseNote(osis: string): {
  note: string | null;
  saveNote: (note: string) => void;
} {
  const db = getUserDatabase();
  const [note, setNote] = useState(() => getVerseNote(db, osis));

  useEffect(() => {
    setNote(getVerseNote(db, osis));
  }, [db, osis]);

  const saveNote = useCallback(
    (nextNote: string) => {
      setVerseNote(db, osis, nextNote);
      setNote(nextNote.trim() ? nextNote.trim() : null);
    },
    [db, osis],
  );

  return { note, saveNote };
}
