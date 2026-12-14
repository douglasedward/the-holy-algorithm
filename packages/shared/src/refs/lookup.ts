import { BOOKS, type BookId, type CanonBook } from './books';

const byId = new Map<string, CanonBook>(BOOKS.map((book) => [book.id, book]));

/**
 * Lowercase, roman-numeral prefixes ("II Kings") as digits, then no periods or
 * whitespace, so "1 Jn.", "1Jn" and "I Jn" all give "1jn".
 */
function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/^(i{1,3})\s+/, (_, roman: string) => `${roman.length} `)
    .replace(/[.\s]/g, '');
}

const byName = new Map<string, CanonBook>(
  BOOKS.flatMap((book) =>
    [book.id, book.name, ...book.aliases].map((name) => [nameKey(name), book] as const),
  ),
);

/** The book with this exact USFM code, or undefined. */
export function bookById(id: string): CanonBook | undefined {
  return byId.get(id);
}

/** The book for a code already known to be valid, such as `Ref.book`. */
export function getBook(id: BookId): CanonBook {
  const book = byId.get(id);
  if (!book) throw new Error(`Unknown book code: ${id}`);
  return book;
}

/** The book a person's spelling names (code, name or alias), or undefined. */
export function bookByName(name: string): CanonBook | undefined {
  return byName.get(nameKey(name));
}
