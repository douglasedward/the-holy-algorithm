import type { SQLiteDatabase } from 'expo-sqlite';

import { getSavedVerse, getVerseNote, removeSavedVerse, saveVerse, setVerseNote } from '../user';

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
});
