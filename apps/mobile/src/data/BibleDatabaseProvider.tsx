import { SQLiteProvider } from 'expo-sqlite';
import type { ReactNode } from 'react';

type BibleDatabaseProviderProps = {
  children: ReactNode;
};

export function BibleDatabaseProvider({ children }: BibleDatabaseProviderProps) {
  return (
    <SQLiteProvider
      databaseName="bible.db"
      assetSource={{ assetId: require('../../assets/bible.db') }}
    >
      {children}
    </SQLiteProvider>
  );
}
