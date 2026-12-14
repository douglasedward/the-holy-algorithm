// OSIS-style references with USFM book codes: parsing, formatting, ranges and
// containment. The Python twin is pipeline/lamp/refs.py; both are tested
// against fixtures/refs.json. See "Reference IDs" in context/architecture.md.
export { BOOKS, type Book, type BookId, type CanonBook } from './books';
export { contains } from './contains';
export { RefError, type RefErrorCode } from './errors';
export { bookById, bookByName, getBook } from './lookup';
export { formatOsis, parseOsis } from './osis';
export { formatReference, parseReference } from './reference';
export type { Point, Ref } from './types';
