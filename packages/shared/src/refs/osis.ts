import { RefError } from './errors';
import { bookById } from './lookup';
import { makeRef, samePoint } from './ref';
import type { Point, Ref } from './types';

// Canonical form only: BOOK.C[.V][-BOOK.C[.V]], ASCII digits, no leading zeros.
// Zero itself passes the syntax check so it can be reported as out of range.
const NUMBER = '(0|[1-9][0-9]*)';
const POINT = `([0-9A-Za-z]+)\\.${NUMBER}(?:\\.${NUMBER})?`;
const OSIS = new RegExp(`^${POINT}(?:-${POINT})?$`);

/**
 * Parses a stored ID (`PHP.4.6`, `PHP.4.6-PHP.4.7`, `PSA.23`). Strict: it
 * accepts only the canonical form that formatOsis produces.
 */
export function parseOsis(input: string): Ref {
  const match = OSIS.exec(input);
  if (!match) throw new RefError('syntax', input);
  const [, startBook = '', startChapter, startVerse, endBook, endChapter, endVerse] = match;

  const isRange = endBook !== undefined;
  if (isRange && (startVerse === undefined) !== (endVerse === undefined)) {
    throw new RefError('syntax', input);
  }

  const book = bookById(startBook);
  if (!book) throw new RefError('unknown_book', input);
  if (isRange) {
    if (!bookById(endBook)) throw new RefError('unknown_book', input);
    if (endBook !== startBook) throw new RefError('cross_book_range', input);
  }

  const start = toPoint(startChapter, startVerse);
  const end = isRange ? toPoint(endChapter, endVerse) : start;
  const ref = makeRef(book, start, end, input);
  if (isRange && samePoint(start, end)) throw new RefError('syntax', input);
  return ref;
}

/** The canonical stored ID for a reference. */
export function formatOsis(ref: Ref): string {
  const start = `${ref.book}.${pointId(ref.start)}`;
  return samePoint(ref.start, ref.end) ? start : `${start}-${ref.book}.${pointId(ref.end)}`;
}

function toPoint(chapter: string | undefined, verse: string | undefined): Point {
  return { chapter: Number(chapter), verse: verse === undefined ? null : Number(verse) };
}

function pointId(point: Point): string {
  return point.verse === null ? `${point.chapter}` : `${point.chapter}.${point.verse}`;
}
