import { z } from 'zod';
import { Translation } from './translation';

const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);

/** A translation and the pinned file its text was built from. */
export const TranslationSource = z.strictObject({
  id: Translation,
  name: z.string(),
  source: z.strictObject({
    provider: z.string(),
    id: z.string(),
    url: z.string(),
    sha256: Sha256,
  }),
});
export type TranslationSource = z.infer<typeof TranslationSource>;

/** A credited third-party dataset (Holy Algorithm, CC BY 4.0) and its pinned files. */
export const DatasetSource = z.strictObject({
  id: z.string(),
  title: z.string(),
  creator: z.string(),
  homepage: z.string(),
  version: z.string(),
  doi: z.string(),
  license: z.string(),
  licenseUrl: z.string(),
  credit: z.string().min(1),
  files: z.array(z.strictObject({ name: z.string(), url: z.string(), sha256: Sha256 })),
});
export type DatasetSource = z.infer<typeof DatasetSource>;

/** `GET /v1/sources`: where every text and dataset Lamp serves comes from. */
export const SourcesResponse = z.strictObject({
  translations: z.array(TranslationSource),
  datasets: z.array(DatasetSource),
});
export type SourcesResponse = z.infer<typeof SourcesResponse>;
