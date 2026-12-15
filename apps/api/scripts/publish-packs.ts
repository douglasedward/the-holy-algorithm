// `pnpm --filter @lamp/api packs:publish`: publish a new pack version from the approved
// content in DATABASE_URL to the Blob store of BLOB_READ_WRITE_TOKEN. Unit 8's Publish
// button calls the same publishPacks. Point it at the dev store unless the content was
// approved for production.
import { closeDb, getDb } from '../src/db/client';
import { PublishError } from '../src/services/packs/build';
import { publishPacks } from '../src/services/packs/publish';
import { blobStore } from '../src/services/packs/store';

try {
  const manifest = await publishPacks(getDb(), blobStore());
  console.log(`published pack version ${manifest.version} at ${manifest.publishedAt}`);
  for (const file of manifest.files) {
    console.log(`  ${file.name}: ${file.bytes} bytes, sha256 ${file.sha256}\n    ${file.url}`);
  }
} catch (error) {
  if (!(error instanceof PublishError)) throw error;
  console.error(`packs:publish: ${error.message}`);
  process.exitCode = 1;
} finally {
  await closeDb();
}
