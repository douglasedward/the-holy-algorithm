import type { Translation } from '@lamp/shared/schemas';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';

import { getUserDatabase } from './user';

/** A finished ritual. `date` is the local calendar day (`2026-12-19`) it was opened on. */
export type RitualDay = {
  date: string;
  osis: string;
  translation: Translation;
  thought: string | null;
  completedAt: number;
};

type RitualRow = {
  date: string;
  osis: string;
  translation: Translation;
  thought: string | null;
  completed_at: number;
};

const COLUMNS = 'date, osis, translation, thought, completed_at';

const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function toDay(row: RitualRow): RitualDay {
  return {
    date: row.date,
    osis: row.osis,
    translation: row.translation,
    thought: row.thought,
    completedAt: row.completed_at,
  };
}

export function getRitualDay(db: SQLiteDatabase, date: string): RitualDay | null {
  const row = db.getFirstSync<RitualRow>(`SELECT ${COLUMNS} FROM ritual_days WHERE date = ?`, date);
  return row ? toDay(row) : null;
}

/** Records the day once. Reading it again can change only the thought. */
export function completeRitual(
  db: SQLiteDatabase,
  day: Pick<RitualDay, 'date' | 'osis' | 'translation' | 'thought'>,
): void {
  db.runSync(
    `INSERT INTO ritual_days (${COLUMNS})
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET thought = excluded.thought`,
    day.date,
    day.osis,
    day.translation,
    day.thought?.trim() || null,
    Date.now(),
  );
  notify();
}

/** Changes a finished day's thought; an empty one deletes the thought and keeps the day. */
export function setRitualThought(db: SQLiteDatabase, date: string, thought: string): void {
  db.runSync('UPDATE ritual_days SET thought = ? WHERE date = ?', thought.trim() || null, date);
  notify();
}

export function getRitualThoughts(db: SQLiteDatabase): RitualDay[] {
  return db
    .getAllSync<RitualRow>(
      `SELECT ${COLUMNS} FROM ritual_days WHERE thought IS NOT NULL ORDER BY date DESC`,
    )
    .map(toDay);
}

/** The finished days in the calendar month of `date`. */
export function countRitualDays(db: SQLiteDatabase, date: string): number {
  return (
    db.getFirstSync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM ritual_days WHERE substr(date, 1, 7) = ?',
      date.slice(0, 7),
    )?.count ?? 0
  );
}

function useRitualQuery<T>(read: (db: SQLiteDatabase) => T): T {
  const db = getUserDatabase();
  const [value, setValue] = useState(() => read(db));

  useEffect(() => {
    const refresh = () => setValue(read(db));
    listeners.add(refresh);
    refresh();
    return () => {
      listeners.delete(refresh);
    };
  }, [db, read]);

  return value;
}

export function useRitualDay(date: string): RitualDay | null {
  const read = useCallback((db: SQLiteDatabase) => getRitualDay(db, date), [date]);
  return useRitualQuery(read);
}

export function useRitualThoughts(): RitualDay[] {
  return useRitualQuery(getRitualThoughts);
}
