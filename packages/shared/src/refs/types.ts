import type { BookId } from './books';

/** A chapter (`verse` null) or a verse within a book. */
export interface Point {
  readonly chapter: number;
  readonly verse: number | null;
}

/**
 * A verse, chapter or range within one book. A single verse or chapter has
 * `start` equal to `end`. Both ends always have the same granularity.
 */
export interface Ref {
  readonly book: BookId;
  readonly start: Point;
  readonly end: Point;
}
