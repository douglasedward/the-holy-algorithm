import type { SourcesResponse } from '@lamp/shared/schemas';
import { Translation } from '@lamp/shared/schemas';
import { findDatasetFiles, findDatasets, findTranslations } from '../db/bible';
import type { Db } from '../db/client';

/**
 * Where everything Lamp serves comes from: each translation's pinned source and each
 * credited dataset with its pinned files (invariant 10). Read from the database only.
 */
export async function getSources(db: Db): Promise<SourcesResponse> {
  const [translations, datasets, files] = await Promise.all([
    findTranslations(db),
    findDatasets(db),
    findDatasetFiles(db),
  ]);
  return {
    translations: translations.map((t) => ({
      id: Translation.parse(t.id),
      name: t.name,
      source: {
        provider: t.sourceProvider,
        id: t.sourceId,
        url: t.sourceUrl,
        sha256: t.sourceSha256,
      },
    })),
    datasets: datasets.map((d) => ({
      id: d.id,
      title: d.title,
      creator: d.creator,
      homepage: d.homepage,
      version: d.version,
      doi: d.doi,
      license: d.license,
      licenseUrl: d.licenseUrl,
      credit: d.credit,
      files: files
        .filter((f) => f.datasetId === d.id)
        .map((f) => ({ name: f.name, url: f.url, sha256: f.sha256 })),
    })),
  };
}
