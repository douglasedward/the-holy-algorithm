import { render, waitFor } from '@testing-library/react-native';
import { PacksProvider } from '../PacksProvider';
import { getCachedPackManifest, readCachedPack, syncPacks } from '../packs';

jest.mock('../packs', () => ({
  getCachedPackManifest: jest.fn(),
  readCachedPack: jest.fn(),
  syncPacks: jest.fn(),
}));

describe('PacksProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('recovers and validates cached packs before reading them or syncing remotely', async () => {
    const calls: string[] = [];
    jest.mocked(getCachedPackManifest).mockImplementation(async () => {
      calls.push('recover');
      return null;
    });
    jest.mocked(readCachedPack).mockImplementation(async () => {
      calls.push('read');
      return null;
    });
    jest.mocked(syncPacks).mockImplementation(async () => {
      calls.push('sync');
      return { status: 'offline' };
    });

    await render(<PacksProvider>{null}</PacksProvider>);

    await waitFor(() => expect(syncPacks).toHaveBeenCalledTimes(1));
    expect(calls.indexOf('recover')).toBe(0);
    expect(calls.indexOf('sync')).toBe(6);
    expect(jest.mocked(readCachedPack).mock.calls.slice(0, 5).flat()).toEqual([
      'moments',
      'votd',
      'notes',
      'context',
      'sources',
    ]);
  });
});
