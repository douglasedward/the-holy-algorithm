import type { CanonBook } from './books';
import { RefError } from './errors';
import type { Point, Ref } from './types';

export function samePoint(a: Point, b: Point): boolean {
  return a.chapter === b.chapter && a.verse === b.verse;
}

/** Orders points; a chapter sorts before its first verse. */
export function comparePoints(a: Point, b: Point): number {
  return a.chapter - b.chapter || (a.verse ?? 0) - (b.verse ?? 0);
}

/**
 * Checks bounds and order, then builds the Ref. Callers have already checked
 * syntax, the book, and that both ends have the same granularity.
 */
export function makeRef(book: CanonBook, start: Point, end: Point, input: string): Ref {
  for (const point of [start, end]) {
    if (point.chapter < 1 || point.chapter > book.chapters) {
      throw new RefError('chapter_out_of_range', input);
    }
    if (point.verse !== null && point.verse < 1) {
      throw new RefError('verse_out_of_range', input);
    }
  }
  if (comparePoints(start, end) > 0) throw new RefError('reversed_range', input);
  return { book: book.id, start, end };
}
