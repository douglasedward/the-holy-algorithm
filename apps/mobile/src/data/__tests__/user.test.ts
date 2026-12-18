import type { SQLiteDatabase } from 'expo-sqlite';

import {
  getSavedVerse,
  getSavedVerses,
  getSavedVersesWithNotes,
  getVerseNote,
  removeSavedVerse,
  saveVerse,
  setVerseNote,
  subscribeToSavedVerse,
  subscribeToVerseNote,
} from '../user';

function createDb() {
  const state = new Map<string, unknown>();
  const db = {
    getFirstSync: jest.fn((sql: string, osis: string) => {
      if (sql.includes('FROM saved_verses')) return state.get(`saved:${osis}`) ?? null;
      if (sql.includes('FROM verse_notes')) return state.get(`note:${osis}`) ?? null;
      return null;
    }),
    runSync: jest.fn((sql: string, ...params: unknown[]) => {
      const osis = String(params[0]);
      if (sql.includes('INSERT INTO saved_verses')) {
        state.set(`saved:${osis}`, {
          osis,
          translation: params[1],
          moment_id: params[2],
          created_at: params[3],
        });
      } else if (sql.includes('DELETE FROM saved_verses')) {
        state.delete(`saved:${osis}`);
      } else if (sql.includes('INSERT INTO verse_notes')) {
        state.set(`note:${osis}`, { note: params[1] });
      } else if (sql.includes('DELETE FROM verse_notes')) {
        state.delete(`note:${osis}`);
      }
    }),
    getAllSync: jest.fn((sql: string) => {
      if (sql.includes('INNER JOIN verse_notes')) {
        return [...state.entries()]
          .filter(([key]) => key.startsWith('saved:'))
          .filter(([key]) => state.has(`note:${key.slice('saved:'.length)}`))
          .map(([key, value]) => ({
            osis: key.slice('saved:'.length),
            created_at: (value as { created_at: number }).created_at,
          }))
          .sort((a, b) => b.created_at - a.created_at)
          .map(({ osis }) => ({ osis }));
      }
      if (sql.includes('FROM saved_verses')) {
        return [...state.entries()]
          .filter(([key]) => key.startsWith('saved:'))
          .map(([, value]) => value)
          .sort(
            (a, b) =>
              (b as { created_at: number }).created_at - (a as { created_at: number }).created_at,
          );
      }
      return [];
    }),
  } as unknown as SQLiteDatabase;

  return { db, state };
}

describe('user verse data', () => {
  it('saves and removes a verse by OSIS reference', () => {
    const { db } = createDb();

    saveVerse(db, 'PHP.4.6', 'BSB', 'anxious');
    expect(getSavedVerse(db, 'PHP.4.6')).toMatchObject({
      osis: 'PHP.4.6',
      translation: 'BSB',
      momentId: 'anxious',
    });

    removeSavedVerse(db, 'PHP.4.6');
    expect(getSavedVerse(db, 'PHP.4.6')).toBeNull();
  });

  it('stores a trimmed private note and removes empty notes', () => {
    const { db } = createDb();

    setVerseNote(db, 'PSA.34.18', '  This helped me.  ');
    expect(getVerseNote(db, 'PSA.34.18')).toBe('This helped me.');

    setVerseNote(db, 'PSA.34.18', '   ');
    expect(getVerseNote(db, 'PSA.34.18')).toBeNull();
  });

  it('lists all saved verses and saved verses that have notes', () => {
    const { db } = createDb();

    saveVerse(db, 'PHP.4.6', 'BSB', 'anxious');
    saveVerse(db, 'PSA.34.18', 'BSB', 'afraid');
    setVerseNote(db, 'PSA.34.18', 'A private note.');

    expect(getSavedVerses(db).map((saved) => saved.osis)).toEqual(
      expect.arrayContaining(['PSA.34.18', 'PHP.4.6']),
    );
    expect(getSavedVersesWithNotes(db).map((saved) => saved.osis)).toEqual(['PSA.34.18']);
  });

  it('notifies mounted verse actions when save or note state changes', () => {
    const { db } = createDb();
    const savedListener = jest.fn();
    const noteListener = jest.fn();
    const unsubscribeSaved = subscribeToSavedVerse('PHP.4.6', savedListener);
    const unsubscribeNote = subscribeToVerseNote('PHP.4.6', noteListener);

    saveVerse(db, 'PHP.4.6', 'BSB');
    setVerseNote(db, 'PHP.4.6', 'A private note.');
    expect(savedListener).toHaveBeenCalledTimes(1);
    expect(noteListener).toHaveBeenCalledTimes(1);

    unsubscribeSaved();
    unsubscribeNote();
    removeSavedVerse(db, 'PHP.4.6');
    setVerseNote(db, 'PHP.4.6', '');
    expect(savedListener).toHaveBeenCalledTimes(1);
    expect(noteListener).toHaveBeenCalledTimes(1);
  });
});
