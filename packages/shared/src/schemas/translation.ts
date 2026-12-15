import { z } from 'zod';

/** The translations Lamp serves. BSB is the default everywhere. */
export const Translation = z.enum(['BSB', 'KJV', 'WEB']);
export type Translation = z.infer<typeof Translation>;

export const DEFAULT_TRANSLATION: Translation = 'BSB';

/** The `translation` query param of the read routes: optional, BSB when absent. */
export const TranslationQuery = z.object({
  translation: Translation.default(DEFAULT_TRANSLATION),
});
export type TranslationQuery = z.infer<typeof TranslationQuery>;
