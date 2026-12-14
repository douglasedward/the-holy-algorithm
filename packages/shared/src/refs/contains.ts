import type { Point, Ref } from './types';

type Bound = readonly [chapter: number, verse: number];

// A chapter point spans all its verses: from before verse 1 to after the last.
const lower = (p: Point): Bound => [p.chapter, p.verse ?? 0];
const upper = (p: Point): Bound => [p.chapter, p.verse ?? Number.POSITIVE_INFINITY];

function atMost(a: Bound, b: Bound): boolean {
  return a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]);
}

/**
 * Whether `inner` lies entirely within `outer`, in the same book. This is how
 * `PRO.3.5` joins to `PRO.3.5-PRO.3.6`, and a chapter contains its verses.
 */
export function contains(outer: Ref, inner: Ref): boolean {
  return (
    outer.book === inner.book &&
    atMost(lower(outer.start), lower(inner.start)) &&
    atMost(upper(inner.end), upper(outer.end))
  );
}
