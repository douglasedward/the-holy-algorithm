// One code per failure kind, shared with pipeline/lamp/refs.py through the
// fixture, so both languages reject the same input for the same reason.
export type RefErrorCode =
  | 'syntax'
  | 'unknown_book'
  | 'chapter_out_of_range'
  | 'verse_out_of_range'
  | 'reversed_range'
  | 'cross_book_range';

export class RefError extends Error {
  override readonly name = 'RefError';

  constructor(
    readonly code: RefErrorCode,
    readonly input: string,
  ) {
    super(`Invalid reference (${code}): ${JSON.stringify(input)}`);
  }
}
