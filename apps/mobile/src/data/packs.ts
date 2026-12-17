import { PACK_SCHEMAS, PackManifest, type PackName } from '@lamp/shared/schemas';
import { CryptoDigestAlgorithm, CryptoEncoding, digestStringAsync } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';

import { fetchApiJson } from './api';

export type PackSyncStatus =
  | { status: 'unchanged'; version: number }
  | { status: 'updated'; version: number }
  | { status: 'offline' }
  | { status: 'failed'; error: string };

type PackSyncOptions = {
  apiUrl?: string;
  fetchImpl?: typeof fetch;
  sha256?: (text: string) => Promise<string>;
};

const packsRoot = () => new Directory(Paths.document, 'lamp-packs');
const currentDirectory = () => new Directory(packsRoot(), 'current');
const previousDirectory = () => new Directory(packsRoot(), 'previous');
const stagingDirectory = (version: number) =>
  new Directory(packsRoot(), `staging-${String(version)}`);

function textEncoderByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export function validatePackPayload(name: PackName, value: unknown): unknown {
  return PACK_SCHEMAS[name].parse(value);
}

export async function getCachedPackManifest() {
  await recoverPackDirectory();
  const current = currentDirectory();
  const manifestFile = new File(current, 'manifest.json');
  if (!manifestFile.exists) return null;

  try {
    const manifest = PackManifest.parse(JSON.parse(await manifestFile.text()));
    await validateCachedPackDirectory(current, manifest);
    return manifest;
  } catch {
    return null;
  }
}

async function recoverPackDirectory(): Promise<void> {
  const current = currentDirectory();
  if (current.exists) return;

  const previous = previousDirectory();
  if (previous.exists) {
    try {
      await restoreDirectory(previous, current);
      return;
    } catch {
      if (previous.exists) previous.delete();
    }
  }

  const root = packsRoot();
  if (!root.exists) return;

  for (const entry of root.list()) {
    if (entry instanceof Directory && entry.name.startsWith('staging-')) {
      try {
        await restoreDirectory(entry, current);
        return;
      } catch {
        entry.delete();
      }
    }
  }
}

async function restoreDirectory(source: Directory, destination: Directory): Promise<void> {
  const manifestFile = new File(source, 'manifest.json');
  if (!manifestFile.exists) throw new Error('recovery manifest is missing');
  const manifest = PackManifest.parse(JSON.parse(await manifestFile.text()));
  await validateCachedPackDirectory(source, manifest);
  await source.move(destination);
}

async function validateCachedPackDirectory(
  directory: Directory,
  manifest: PackManifest,
): Promise<void> {
  for (const packFile of manifest.files) {
    const file = new File(directory, `${packFile.name}.json`);
    if (!file.exists) throw new Error(`${packFile.name}: cached pack is missing`);

    const body = await file.text();
    if (textEncoderByteLength(body) !== packFile.bytes) {
      throw new Error(`${packFile.name}: cached byte size mismatch`);
    }
    if ((await sha256Text(body)) !== packFile.sha256) {
      throw new Error(`${packFile.name}: cached SHA-256 mismatch`);
    }

    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      throw new Error(`${packFile.name}: cached invalid JSON`);
    }
    validatePackPayload(packFile.name, json);
  }

  const manifestFile = new File(directory, 'manifest.json');
  if (!manifestFile.exists) throw new Error('cached manifest is missing');
  const manifestBody = await manifestFile.text();
  const cachedManifest = PackManifest.parse(JSON.parse(manifestBody));
  if (cachedManifest.version !== manifest.version) {
    throw new Error('cached manifest version mismatch');
  }
}

export async function readCachedPack(name: PackName) {
  const file = new File(currentDirectory(), `${name}.json`);
  if (!file.exists) return null;

  try {
    return validatePackPayload(name, JSON.parse(await file.text()));
  } catch {
    return null;
  }
}

async function sha256Text(text: string): Promise<string> {
  return digestStringAsync(CryptoDigestAlgorithm.SHA256, text, {
    encoding: CryptoEncoding.HEX,
  });
}

export async function syncPacks(options: PackSyncOptions = {}): Promise<PackSyncStatus> {
  const apiUrl = options.apiUrl ?? process.env.EXPO_PUBLIC_API_URL;
  if (!apiUrl) return { status: 'offline' };

  try {
    const fetchImpl = options.fetchImpl;
    const manifestFetch = fetchImpl
      ? async (url: string) => {
          const response = await fetchImpl(url);
          if (!response.ok) {
            throw new Error(`API request failed with status ${response.status}`);
          }
          return response;
        }
      : undefined;

    let manifest: PackManifest;
    if (manifestFetch) {
      const response = await manifestFetch(`${apiUrl.replace(/\/$/, '')}/v1/packs/manifest`);
      manifest = PackManifest.parse(await response.json());
    } else {
      manifest = await fetchApiJson(
        (value) => PackManifest.parse(value),
        `${apiUrl.replace(/\/$/, '')}/v1/packs/manifest`,
      );
    }

    const cached = await getCachedPackManifest();
    if (cached?.version === manifest.version) {
      return { status: 'unchanged', version: manifest.version };
    }

    const root = packsRoot();
    if (!root.exists) root.create();

    const staging = stagingDirectory(manifest.version);
    if (staging.exists) staging.delete();
    staging.create();

    const hashText = options.sha256 ?? sha256Text;

    try {
      for (const packFile of manifest.files) {
        const response = fetchImpl ? await fetchImpl(packFile.url) : await fetch(packFile.url);
        if (!response.ok) {
          throw new Error(`Pack download failed with status ${response.status}`);
        }

        const body = await response.text();
        if (textEncoderByteLength(body) !== packFile.bytes) {
          throw new Error(`${packFile.name}: byte size mismatch`);
        }
        if ((await hashText(body)) !== packFile.sha256) {
          throw new Error(`${packFile.name}: SHA-256 mismatch`);
        }

        let json: unknown;
        try {
          json = JSON.parse(body);
        } catch {
          throw new Error(`${packFile.name}: invalid JSON`);
        }
        validatePackPayload(packFile.name, json);

        const file = new File(staging, `${packFile.name}.json`);
        file.write(body);
      }

      const manifestFile = new File(staging, 'manifest.json');
      manifestFile.write(`${JSON.stringify(manifest, null, 2)}\n`);

      const current = currentDirectory();
      const previous = previousDirectory();
      if (previous.exists) previous.delete();

      if (current.exists) {
        await current.move(previous);
      }

      try {
        await staging.move(current);
      } catch (error) {
        if (previous.exists) await previous.move(current);
        throw error;
      }

      if (previous.exists) previous.delete();
      return { status: 'updated', version: manifest.version };
    } catch (error) {
      if (staging.exists) staging.delete();
      throw error;
    }
  } catch (error) {
    return {
      status: 'failed',
      error: error instanceof Error ? error.message : 'Pack sync failed',
    };
  }
}
