import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * The schema of lamp.db, one entry per version, in order. Add an entry to change it; never
 * edit one that has shipped. Version 1 uses IF NOT EXISTS because the first builds created
 * its tables before they recorded a version.
 */
export const MIGRATIONS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS saved_verses (
     osis TEXT PRIMARY KEY,
     translation TEXT NOT NULL CHECK (translation IN ('BSB', 'KJV', 'WEB')),
     moment_id TEXT,
     created_at INTEGER NOT NULL
   );
   CREATE TABLE IF NOT EXISTS verse_notes (
     osis TEXT PRIMARY KEY,
     note TEXT NOT NULL,
     updated_at INTEGER NOT NULL
   );`,
  `CREATE TABLE ritual_days (
     date TEXT PRIMARY KEY,
     osis TEXT NOT NULL,
     translation TEXT NOT NULL CHECK (translation IN ('BSB', 'KJV', 'WEB')),
     thought TEXT,
     completed_at INTEGER NOT NULL
   );`,
];

/** Applies every version the database doesn't have yet, each in its own transaction. */
export function migrateUserDatabase(
  db: SQLiteDatabase,
  migrations: readonly string[] = MIGRATIONS,
): void {
  db.execSync('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY)');
  const current =
    db.getFirstSync<{ version: number | null }>(
      'SELECT MAX(version) AS version FROM schema_version',
    )?.version ?? 0;

  migrations.forEach((sql, index) => {
    const version = index + 1;
    if (version <= current) return;
    db.withTransactionSync(() => {
      db.execSync(sql);
      db.runSync('INSERT INTO schema_version (version) VALUES (?)', version);
    });
  });
}
