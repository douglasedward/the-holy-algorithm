import { formatOsis, formatReference, type Ref } from '@lamp/shared/refs';
import type {
  PassageChapter,
  PassageResponse,
  PassageVerse,
  Translation,
} from '@lamp/shared/schemas';
import { type ChapterRow, findChapters, findVerses, type VerseRow } from '../db/bible';
import type { Db } from '../db/client';
import { NotFoundError } from '../lib/errors';

/**
 * Any reference (a verse, range, cross-chapter range, chapter or chapter range) in one
 * translation, grouped by chapter. Omitted verses stay in place. A chapter's
 * superscription comes only when the passage includes its verse 1. No size cap: a range
 * never leaves its book. See "Data API v1" in context/architecture.md.
 */
export async function getPassage(
  db: Db,
  ref: Ref,
  translation: Translation,
): Promise<PassageResponse> {
  const osis = formatOsis(ref);
  const { start, end } = ref;
  const chapters = await findChapters(db, translation, ref.book, start.chapter, end.chapter);
  const notFound = () => new NotFoundError(`${osis} isn't in the ${translation} text`);

  // Every chapter of the span must exist, and a verse range's ends must be in theirs.
  if (chapters.length !== end.chapter - start.chapter + 1) throw notFound();
  const first = chapters[0];
  const last = chapters.at(-1);
  if (!first || !last) throw notFound();
  if (start.verse !== null && start.verse > first.verseCount) throw notFound();
  if (end.verse !== null && end.verse > last.verseCount) throw notFound();

  const rows = await findVerses(
    db,
    translation,
    ref.book,
    { chapter: start.chapter, verse: start.verse ?? 1 },
    { chapter: end.chapter, verse: end.verse ?? last.verseCount },
  );
  return {
    osis,
    reference: formatReference(ref),
    translation,
    chapters: groupByChapter(chapters, rows),
  };
}

/** The verse rows under their chapters, with a title only where verse 1 is included. */
export function groupByChapter(chapters: ChapterRow[], rows: VerseRow[]): PassageChapter[] {
  return chapters.map((chapter) => {
    const verses = rows.filter((row) => row.chapter === chapter.chapter);
    const includesVerse1 = verses[0]?.verse === 1;
    return {
      osis: chapter.osis,
      ...(includesVerse1 && chapter.superscription !== null
        ? { superscription: chapter.superscription }
        : {}),
      verses: verses.map(toPassageVerse),
    };
  });
}

function toPassageVerse(row: VerseRow): PassageVerse {
  if (row.omitted || row.text === null) return { osis: row.osis, omitted: true };
  return { osis: row.osis, text: row.text };
}
