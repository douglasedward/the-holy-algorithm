import { RefError } from './errors';
import { bookByName, getBook } from './lookup';
import { makeRef, samePoint } from './ref';
import type { Point, Ref } from './types';

// "<book> [C[:V]][-C[:V]]" as people write it. The book is a name, alias or
// USFM code, optionally with a numeral prefix (1, 2, 3, I, II, III). ASCII letters
// only, matching the Python twin.
const NUMBER = '([0-9]+)';
const SEP = '\\s*[:.]\\s*';
const DASH = '\\s*[-–—]\\s*';
const BOOK = '((?:[1-3]|[Ii]{1,3})?\\s*[A-Za-z][A-Za-z.\\s]*?)';
const REFERENCE = new RegExp(
  `^\\s*${BOOK}\\s*(?:${NUMBER}(?:${SEP}${NUMBER})?(?:${DASH}${NUMBER}(?:${SEP}${NUMBER})?)?)?\\s*$`,
);

/**
 * Parses a reference as people write it: "Philippians 4:6-7", "Ps 23",
 * "1 Jn 1:9", "Isaiah 52:13–53:12". In a one-chapter book a bare number is a
 * verse ("Jude 24") and the bare name is the whole book ("Jude").
 */
export function parseReference(input: string): Ref {
  const match = REFERENCE.exec(input);
  if (!match) throw new RefError('syntax', input);
  const [, name = '', a, b, c, d] = match;

  const book = bookByName(name);
  if (!book) throw new RefError('unknown_book', input);

  const span = spanOf(book.chapters === 1, toNumber(a), toNumber(b), toNumber(c), toNumber(d));
  if (!span) throw new RefError('syntax', input);
  return makeRef(book, span[0], span[1], input);
}

/** The display form: "Philippians 4:6–7", "Psalms 23–24", "Jude 1:24". */
export function formatReference(ref: Ref): string {
  const book = getBook(ref.book);
  const { start, end } = ref;

  if (start.verse === null || end.verse === null) {
    if (samePoint(start, end))
      return book.chapters === 1 ? book.name : `${book.name} ${start.chapter}`;
    // A run of chapters is "Psalms 23–24", while one psalm is "Psalm 23".
    const name = book.id === 'PSA' ? 'Psalms' : book.name;
    return `${name} ${start.chapter}–${end.chapter}`;
  }

  const head = `${book.name} ${start.chapter}:${start.verse}`;
  if (samePoint(start, end)) return head;
  return start.chapter === end.chapter
    ? `${head}–${end.verse}`
    : `${head}–${end.chapter}:${end.verse}`;
}

/** Reads "a[:b][-c[:d]]" into start and end points, or null if the shape is invalid. */
function spanOf(
  oneChapter: boolean,
  a: number | undefined,
  b: number | undefined,
  c: number | undefined,
  d: number | undefined,
): [Point, Point] | null {
  if (a === undefined) return oneChapter ? [chapter(1), chapter(1)] : null;
  if (b === undefined) {
    if (d !== undefined) return null; // "John 3-4:2" mixes a chapter and a verse
    const last = c ?? a;
    return oneChapter ? [verse(1, a), verse(1, last)] : [chapter(a), chapter(last)];
  }
  if (c === undefined) return [verse(a, b), verse(a, b)];
  return d === undefined ? [verse(a, b), verse(a, c)] : [verse(a, b), verse(c, d)];
}

function chapter(n: number): Point {
  return { chapter: n, verse: null };
}

function verse(c: number, v: number): Point {
  return { chapter: c, verse: v };
}

function toNumber(digits: string | undefined): number | undefined {
  return digits === undefined ? undefined : Number(digits);
}
