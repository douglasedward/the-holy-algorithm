import { zValidator } from '@hono/zod-validator';
import { parseOsis, type Ref, RefError } from '@lamp/shared/refs';
import { OsisParam, TranslationQuery } from '@lamp/shared/schemas';
import { InvalidReferenceError, InvalidTranslationError } from './errors';

/** `?translation=`: BSB, KJV or WEB, BSB when absent; anything else is a 400. */
export const translationQuery = zValidator('query', TranslationQuery, (result) => {
  if (!result.success) {
    throw new InvalidTranslationError('translation must be one of BSB, KJV or WEB');
  }
});

export const osisParam = zValidator('param', OsisParam);

/** Parses a canonical OSIS ID; a `RefError` becomes a 400 that keeps its code. */
export function toRef(osis: string): Ref {
  try {
    return parseOsis(osis);
  } catch (error) {
    if (error instanceof RefError) throw new InvalidReferenceError(error.message);
    throw error;
  }
}
