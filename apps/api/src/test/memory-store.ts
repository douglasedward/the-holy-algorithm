import type { PackStore } from '../services/packs/store';

/** A Blob store in memory, for the tests: the files it was given, by path. */
export function memoryStore(): PackStore & { files: Map<string, string> } {
  const files = new Map<string, string>();
  return {
    files,
    async put(pathname, body) {
      if (files.has(pathname)) throw new Error(`blob path already exists: ${pathname}`);
      files.set(pathname, body);
      return `https://blob.test/${pathname}`;
    },
  };
}
