import type { SQLiteDatabase } from 'expo-sqlite';

type Param = string | number | null;

type NodeDatabase = {
  exec(sql: string): void;
  prepare(sql: string): {
    all(...params: Param[]): unknown[];
    get(...params: Param[]): unknown;
    run(...params: Param[]): unknown;
  };
};

const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => NodeDatabase;
};

/** A real in-memory SQLite behind the part of expo-sqlite's sync API that src/data uses. */
export function createTestDatabase(): SQLiteDatabase {
  const db = new DatabaseSync(':memory:');
  const database = {
    execSync: (sql: string) => db.exec(sql),
    getAllSync: (sql: string, ...params: Param[]) => db.prepare(sql).all(...params),
    getFirstSync: (sql: string, ...params: Param[]) => db.prepare(sql).get(...params) ?? null,
    runSync: (sql: string, ...params: Param[]) => db.prepare(sql).run(...params),
    withTransactionSync: (task: () => void) => {
      db.exec('BEGIN');
      try {
        task();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return database as unknown as SQLiteDatabase;
}
