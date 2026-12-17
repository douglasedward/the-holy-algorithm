import {
  type MomentsPack,
  MomentsPack as MomentsPackSchema,
  type NotesPack,
  NotesPack as NotesPackSchema,
  type VotdPack,
  VotdPack as VotdPackSchema,
} from '@lamp/shared/schemas';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';

import { getCachedPackManifest, type PackSyncStatus, readCachedPack, syncPacks } from './packs';

type CachedPacks = {
  moments: MomentsPack | null;
  votd: VotdPack | null;
  notes: NotesPack | null;
};

type PacksContextValue = {
  packs: CachedPacks;
  loading: boolean;
  syncStatus: PackSyncStatus;
  refresh: () => Promise<void>;
};

const emptyPacks: CachedPacks = { moments: null, votd: null, notes: null };
const PacksContext = createContext<PacksContextValue | null>(null);

async function readPacks(): Promise<CachedPacks> {
  const [moments, votd, notes] = await Promise.all([
    readCachedPack('moments'),
    readCachedPack('votd'),
    readCachedPack('notes'),
  ]);

  return {
    moments: moments === null ? null : MomentsPackSchema.parse(moments),
    votd: votd === null ? null : VotdPackSchema.parse(votd),
    notes: notes === null ? null : NotesPackSchema.parse(notes),
  };
}

export function PacksProvider({ children }: { children: ReactNode }) {
  const [packs, setPacks] = useState(emptyPacks);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<PackSyncStatus>({ status: 'offline' });

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await getCachedPackManifest();
      setPacks(await readPacks());
      const status = await syncPacks();
      setSyncStatus(status);
      setPacks(await readPacks());
    } catch (error) {
      setSyncStatus({
        status: 'failed',
        error: error instanceof Error ? error.message : 'Pack refresh failed',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <PacksContext.Provider value={{ packs, loading, syncStatus, refresh }}>
      {children}
    </PacksContext.Provider>
  );
}

export function usePacks(): PacksContextValue {
  const value = useContext(PacksContext);
  if (!value) {
    throw new Error('usePacks must be used within PacksProvider');
  }
  return value;
}
