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
 * `lamp-packs` in Production. Blob overwrites are disabled so independent databases cannot
 * replace an existing immutable version. A failed publish reserves a version, which may leave
 * partial objects behind. The next publish reserves a new version, so it never reuses those paths.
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
        allowOverwrite: false,
      });
      return blob.url;
    },
  };
}
