import { z } from 'zod';
import { Translation } from './translation';

/** The `:osis` path param of the verse and passage routes, parsed by `@lamp/shared/refs`. */
export const OsisParam = z.object({ osis: z.string() });
export type OsisParam = z.infer<typeof OsisParam>;

/**
 * One verse in a passage: its text, or `omitted` when the translation lacks it (Acts 8:37
 * in BSB). Never an empty string.
 */
export const PassageVerse = z.union([
  z.strictObject({ osis: z.string(), text: z.string().min(1) }),
  z.strictObject({ osis: z.string(), omitted: z.literal(true) }),
]);
export type PassageVerse = z.infer<typeof PassageVerse>;

/** `GET /v1/verses/:osis`: one verse, labeled with its reference and translation. */
export const VerseResponse = z.union([
  z.strictObject({
    osis: z.string(),
    reference: z.string(),
    translation: Translation,
    text: z.string().min(1),
  }),
  z.strictObject({
    osis: z.string(),
    reference: z.string(),
    translation: Translation,
    omitted: z.literal(true),
  }),
]);
export type VerseResponse = z.infer<typeof VerseResponse>;
