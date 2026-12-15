import { z } from 'zod';
import { Translation } from './translation';
import { PassageVerse } from './verses';

/**
 * One chapter of a passage. `superscription` (a Psalm's title) is present only when the
 * passage includes the chapter's verse 1, and is never part of verse 1's text.
 */
export const PassageChapter = z.strictObject({
  osis: z.string(),
  superscription: z.string().min(1).optional(),
  verses: z.array(PassageVerse).min(1),
});
export type PassageChapter = z.infer<typeof PassageChapter>;

/**
 * `GET /v1/passages/:osis`: a verse, range, chapter or chapter range, grouped by chapter.
 * The envelope's reference and translation label every verse in it.
 */
export const PassageResponse = z.strictObject({
  osis: z.string(),
  reference: z.string(),
  translation: Translation,
  chapters: z.array(PassageChapter).min(1),
});
export type PassageResponse = z.infer<typeof PassageResponse>;
