import { put } from '@vercel/blob';
import { ConfigError } from '../../db/client';

/** Where pack files are uploaded: Vercel Blob, or memory in the tests. */
export interface PackStore {
  /** Uploads one file and returns its public URL. */
  put(pathname: string, body: string): Promise<string>;
}

// A year: a published file never changes (invariant 4).
const ONE_YEAR = 31_536_000;

/**
 * The Blob store named by BLOB_READ_WRITE_TOKEN: `lamp-packs-dev` locally and in Preview,
 * `lamp-packs` in Production. A path is overwritten only when a failed publish left it
 * behind: the version number is taken under the publish lock, one past the last committed
 * version, so a committed version's files are never written again.
 */
export function blobStore(token = process.env.BLOB_READ_WRITE_TOKEN): PackStore {
  if (!token) throw new ConfigError('BLOB_READ_WRITE_TOKEN is not set');
  return {
    async put(pathname, body) {
      const blob = await put(pathname, body, {
        access: 'public',
        token,
        contentType: 'application/json; charset=utf-8',
        cacheControlMaxAge: ONE_YEAR,
        addRandomSuffix: false,
        allowOverwrite: true,
      });
      return blob.url;
    },
  };
}
