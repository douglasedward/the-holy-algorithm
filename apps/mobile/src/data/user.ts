import type { Translation } from '@lamp/shared/schemas';
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';

let userDatabase: SQLiteDatabase | null = null;
const savedVerseListeners = new Map<string, Set<() => void>>();
const verseNoteListeners = new Map<string, Set<() => void>>();

function subscribe(
  listeners: Map<string, Set<() => void>>,
  osis: string,
  listener: () => void,
): () => void {
  const osisListeners = listeners.get(osis) ?? new Set<() => void>();
  osisListeners.add(listener);
  listeners.set(osis, osisListeners);

  return () => {
    osisListeners.delete(listener);
    if (osisListeners.size === 0) listeners.delete(osis);
  };
}

function notify(listeners: Map<string, Set<() => void>>, osis: string): void {
  for (const listener of listeners.get(osis) ?? []) {
    listener();
  }
}

export function subscribeToSavedVerse(osis: string, listener: () => void): () => void {
  return subscribe(savedVerseListeners, osis, listener);
}

export function subscribeToVerseNote(osis: string, listener: () => void): () => void {
  return subscribe(verseNoteListeners, osis, listener);
}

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
  notify(savedVerseListeners, osis);
}

export function removeSavedVerse(db: SQLiteDatabase, osis: string): void {
  db.runSync('DELETE FROM saved_verses WHERE osis = ?', osis);
  notify(savedVerseListeners, osis);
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
    notify(verseNoteListeners, osis);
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
  notify(verseNoteListeners, osis);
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
    const refresh = () => setSaved(getSavedVerse(db, osis) !== null);
    const unsubscribe = subscribeToSavedVerse(osis, refresh);
    refresh();
    return unsubscribe;
  }, [db, osis]);

  const toggleSaved = useCallback(() => {
    const currentlySaved = getSavedVerse(db, osis) !== null;
    if (currentlySaved) {
      removeSavedVerse(db, osis);
      return false;
    }

    saveVerse(db, osis, translation, momentId);
    return true;
  }, [db, momentId, osis, translation]);

  return { saved, toggleSaved };
}

export function useVerseNote(osis: string): {
  note: string | null;
  saveNote: (note: string) => void;
} {
  const db = getUserDatabase();
  const [note, setNote] = useState(() => getVerseNote(db, osis));

  useEffect(() => {
    const refresh = () => setNote(getVerseNote(db, osis));
    const unsubscribe = subscribeToVerseNote(osis, refresh);
    refresh();
    return unsubscribe;
  }, [db, osis]);

  const saveNote = useCallback(
    (nextNote: string) => {
      setVerseNote(db, osis, nextNote);
    },
    [db, osis],
  );

  return { note, saveNote };
}
