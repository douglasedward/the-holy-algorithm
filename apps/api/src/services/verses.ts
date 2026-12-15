import { formatOsis, formatReference, type Ref } from '@lamp/shared/refs';
import type { Translation, VerseResponse } from '@lamp/shared/schemas';
import { findVerses } from '../db/bible';
import type { Db } from '../db/client';
import { NotAVerseError, NotFoundError } from '../lib/errors';

/**
 * One verse in one translation, labeled with its reference and translation. A verse the
 * translation omits comes back as `omitted: true`, never as an empty string.
 */
export async function getVerse(db: Db, ref: Ref, translation: Translation): Promise<VerseResponse> {
  const osis = formatOsis(ref);
  const { start, end } = ref;
  if (
    start.verse === null ||
    end.verse === null ||
    start.chapter !== end.chapter ||
    start.verse !== end.verse
  ) {
    throw new NotAVerseError(`${osis} isn't a single verse: use /v1/passages/${osis}`);
  }
  const point = { chapter: start.chapter, verse: start.verse };
  const [row] = await findVerses(db, translation, ref.book, point, point);
  if (!row) throw new NotFoundError(`${osis} isn't in the ${translation} text`);

  const label = { osis, reference: formatReference(ref), translation };
  if (row.omitted || row.text === null) return { ...label, omitted: true };
  return { ...label, text: row.text };
}
