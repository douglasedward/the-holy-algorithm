import { createTestDatabase } from '../../testing/sqlite';
import { MIGRATIONS, migrateUserDatabase } from '../migrations';
import { getSavedVerse, getVerseNote } from '../user';

/** lamp.db exactly as the version 1 app created it (units 17 to 20). */
const VERSION_1 = `
  CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY);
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
  INSERT INTO saved_verses VALUES ('PHP.4.6', 'KJV', 'anxious', 10);
  INSERT INTO verse_notes VALUES ('PHP.4.6', 'A private note.', 20);
`;

const version = (db: ReturnType<typeof createTestDatabase>) =>
  db.getFirstSync<{ version: number }>('SELECT MAX(version) AS version FROM schema_version')
    ?.version;

describe('migrateUserDatabase', () => {
  it('brings a new database to the latest version', () => {
    const db = createTestDatabase();
    migrateUserDatabase(db);

    expect(version(db)).toBe(2);
    for (const table of ['saved_verses', 'verse_notes', 'ritual_days']) {
      expect(db.getAllSync(`SELECT * FROM ${table}`)).toEqual([]);
    }
  });

  it('keeps the saves and notes of a version 1 device', () => {
    const db = createTestDatabase();
    db.execSync(VERSION_1);
    migrateUserDatabase(db);

    expect(version(db)).toBe(2);
    expect(getSavedVerse(db, 'PHP.4.6')).toEqual({
      osis: 'PHP.4.6',
      translation: 'KJV',
      momentId: 'anxious',
      createdAt: 10,
    });
    expect(getVerseNote(db, 'PHP.4.6')).toBe('A private note.');
    expect(db.getAllSync('SELECT * FROM ritual_days')).toEqual([]);
  });

  it('changes nothing on a second run', () => {
    const db = createTestDatabase();
    migrateUserDatabase(db);
    db.execSync("INSERT INTO ritual_days VALUES ('2026-12-19', 'PHP.4.6', 'BSB', NULL, 1)");
    migrateUserDatabase(db);

    expect(db.getAllSync('SELECT version FROM schema_version')).toHaveLength(MIGRATIONS.length);
    expect(db.getAllSync('SELECT * FROM ritual_days')).toHaveLength(1);
  });

  it('rolls a failed migration back and leaves its version unrecorded', () => {
    const db = createTestDatabase();
    db.execSync(VERSION_1);
    const broken = [...MIGRATIONS.slice(0, 1), 'CREATE TABLE half_done (id INTEGER); NOT SQL;'];

    expect(() => migrateUserDatabase(db, broken)).toThrow();
    expect(version(db)).toBe(1);
    expect(db.getAllSync("SELECT * FROM sqlite_master WHERE name = 'half_done'")).toEqual([]);
  });
});
