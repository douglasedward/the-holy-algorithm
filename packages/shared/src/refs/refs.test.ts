import { describe, expect, it } from 'vitest';
import { z } from 'zod';
// The cross-language fixture, also read by pipeline/tests/test_refs.py.
import rawFixture from '../../../../fixtures/refs.json' with { type: 'json' };
import {
  BOOKS,
  contains,
  formatOsis,
  formatReference,
  parseOsis,
  parseReference,
  RefError,
  type RefErrorCode,
} from './index';

const ErrorCode = z.enum([
  'syntax',
  'unknown_book',
  'chapter_out_of_range',
  'verse_out_of_range',
  'reversed_range',
  'cross_book_range',
]);
const Invalid = z.array(z.object({ input: z.string(), error: ErrorCode }));
const Fixture = z.object({
  books: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      chapters: z.number().int(),
      aliases: z.array(z.string()),
    }),
  ),
  format: z.array(z.object({ osis: z.string(), display: z.string() })),
  parse: z.array(z.object({ input: z.string(), osis: z.string() })),
  invalidOsis: Invalid,
  invalidReference: Invalid,
  contains: z.array(z.object({ outer: z.string(), inner: z.string(), expected: z.boolean() })),
});

const fixture = Fixture.parse(rawFixture);

function errorCodeOf(fn: () => unknown): RefErrorCode | 'no error' {
  try {
    fn();
  } catch (error) {
    if (error instanceof RefError) return error.code;
    throw error;
  }
  return 'no error';
}

describe('book table', () => {
  it('matches the shared fixture', () => {
    expect(BOOKS).toEqual(fixture.books);
  });

  const names = fixture.books.flatMap((book) =>
    [book.id, book.name, ...book.aliases].map((name) => ({ name, id: book.id })),
  );

  it.for(names)('resolves "$name" to $id', ({ name, id }) => {
    expect(parseReference(`${name} 1:1`).book).toBe(id);
  });
});

describe.for(fixture.format)('$osis ⇄ $display', ({ osis, display }) => {
  it('formats the ID for display', () => {
    expect(formatReference(parseOsis(osis))).toBe(display);
  });

  it('round-trips the ID', () => {
    expect(formatOsis(parseOsis(osis))).toBe(osis);
  });

  it('parses the display form back to the ID', () => {
    expect(formatOsis(parseReference(display))).toBe(osis);
  });
});

describe('parseReference', () => {
  it.for(fixture.parse)('parses "$input" as $osis', ({ input, osis }) => {
    expect(formatOsis(parseReference(input))).toBe(osis);
  });

  it.for(fixture.invalidReference)('rejects "$input" with $error', ({ input, error }) => {
    expect(errorCodeOf(() => parseReference(input))).toBe(error);
  });
});

describe('parseOsis', () => {
  it.for(fixture.invalidOsis)('rejects "$input" with $error', ({ input, error }) => {
    expect(errorCodeOf(() => parseOsis(input))).toBe(error);
  });
});

describe('contains', () => {
  it.for(fixture.contains)('$outer contains $inner: $expected', ({ outer, inner, expected }) => {
    expect(contains(parseOsis(outer), parseOsis(inner))).toBe(expected);
  });
});
