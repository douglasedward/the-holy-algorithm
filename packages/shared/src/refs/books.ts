// The 66-book Protestant canon in canonical order, keyed by USFM book code (the
// codes helloao uses). Chapter counts agree across BSB, KJV and WEB. Mirrored in
// pipeline/lamp/refs.py; fixtures/refs.json holds the same table and both test
// suites check against it, so edit all three together.

export interface Book {
  readonly id: string;
  /** Display name, as used in references ("Psalm 23:1"). */
  readonly name: string;
  readonly chapters: number;
  /** Other accepted spellings, beyond the code and the name. */
  readonly aliases: readonly string[];
}

export const BOOKS = [
  { id: 'GEN', name: 'Genesis', chapters: 50, aliases: ['Ge', 'Gn'] },
  { id: 'EXO', name: 'Exodus', chapters: 40, aliases: ['Exod', 'Ex'] },
  { id: 'LEV', name: 'Leviticus', chapters: 27, aliases: ['Lv'] },
  { id: 'NUM', name: 'Numbers', chapters: 36, aliases: ['Nm', 'Nb'] },
  { id: 'DEU', name: 'Deuteronomy', chapters: 34, aliases: ['Deut', 'Dt'] },
  { id: 'JOS', name: 'Joshua', chapters: 24, aliases: ['Josh', 'Jsh'] },
  { id: 'JDG', name: 'Judges', chapters: 21, aliases: ['Judg', 'Jg'] },
  { id: 'RUT', name: 'Ruth', chapters: 4, aliases: ['Rth', 'Ru'] },
  { id: '1SA', name: '1 Samuel', chapters: 31, aliases: ['1 Sam', '1 Sm'] },
  { id: '2SA', name: '2 Samuel', chapters: 24, aliases: ['2 Sam', '2 Sm'] },
  { id: '1KI', name: '1 Kings', chapters: 22, aliases: ['1 Kgs', '1 Kgdms'] },
  { id: '2KI', name: '2 Kings', chapters: 25, aliases: ['2 Kgs', '2 Kgdms'] },
  { id: '1CH', name: '1 Chronicles', chapters: 29, aliases: ['1 Chr', '1 Chron'] },
  { id: '2CH', name: '2 Chronicles', chapters: 36, aliases: ['2 Chr', '2 Chron'] },
  { id: 'EZR', name: 'Ezra', chapters: 10, aliases: [] },
  { id: 'NEH', name: 'Nehemiah', chapters: 13, aliases: [] },
  { id: 'EST', name: 'Esther', chapters: 10, aliases: ['Esth'] },
  { id: 'JOB', name: 'Job', chapters: 42, aliases: ['Jb'] },
  { id: 'PSA', name: 'Psalm', chapters: 150, aliases: ['Psalms', 'Ps', 'Pss'] },
  { id: 'PRO', name: 'Proverbs', chapters: 31, aliases: ['Prov', 'Prv', 'Pr'] },
  { id: 'ECC', name: 'Ecclesiastes', chapters: 12, aliases: ['Eccl', 'Eccles', 'Qoh'] },
  {
    id: 'SNG',
    name: 'Song of Solomon',
    chapters: 8,
    aliases: ['Song of Songs', 'Song', 'Sg', 'Canticles'],
  },
  { id: 'ISA', name: 'Isaiah', chapters: 66, aliases: ['Is'] },
  { id: 'JER', name: 'Jeremiah', chapters: 52, aliases: ['Jr'] },
  { id: 'LAM', name: 'Lamentations', chapters: 5, aliases: ['La'] },
  { id: 'EZK', name: 'Ezekiel', chapters: 48, aliases: ['Ezek', 'Eze'] },
  { id: 'DAN', name: 'Daniel', chapters: 12, aliases: ['Dn'] },
  { id: 'HOS', name: 'Hosea', chapters: 14, aliases: ['Ho'] },
  { id: 'JOL', name: 'Joel', chapters: 3, aliases: ['Jl'] },
  { id: 'AMO', name: 'Amos', chapters: 9, aliases: ['Am'] },
  { id: 'OBA', name: 'Obadiah', chapters: 1, aliases: ['Obad', 'Ob'] },
  { id: 'JON', name: 'Jonah', chapters: 4, aliases: ['Jnh'] },
  { id: 'MIC', name: 'Micah', chapters: 7, aliases: ['Mi'] },
  { id: 'NAM', name: 'Nahum', chapters: 3, aliases: ['Nah', 'Na'] },
  { id: 'HAB', name: 'Habakkuk', chapters: 3, aliases: ['Hb'] },
  { id: 'ZEP', name: 'Zephaniah', chapters: 3, aliases: ['Zeph', 'Zp'] },
  { id: 'HAG', name: 'Haggai', chapters: 2, aliases: ['Hg'] },
  { id: 'ZEC', name: 'Zechariah', chapters: 14, aliases: ['Zech', 'Zc'] },
  { id: 'MAL', name: 'Malachi', chapters: 4, aliases: ['Ml'] },
  { id: 'MAT', name: 'Matthew', chapters: 28, aliases: ['Matt', 'Mt'] },
  { id: 'MRK', name: 'Mark', chapters: 16, aliases: ['Mk'] },
  { id: 'LUK', name: 'Luke', chapters: 24, aliases: ['Lk'] },
  { id: 'JHN', name: 'John', chapters: 21, aliases: ['Jn'] },
  { id: 'ACT', name: 'Acts', chapters: 28, aliases: ['Ac'] },
  { id: 'ROM', name: 'Romans', chapters: 16, aliases: ['Rm'] },
  { id: '1CO', name: '1 Corinthians', chapters: 16, aliases: ['1 Cor'] },
  { id: '2CO', name: '2 Corinthians', chapters: 13, aliases: ['2 Cor'] },
  { id: 'GAL', name: 'Galatians', chapters: 6, aliases: ['Ga'] },
  { id: 'EPH', name: 'Ephesians', chapters: 6, aliases: ['Ephes'] },
  { id: 'PHP', name: 'Philippians', chapters: 4, aliases: ['Phil'] },
  { id: 'COL', name: 'Colossians', chapters: 4, aliases: [] },
  { id: '1TH', name: '1 Thessalonians', chapters: 5, aliases: ['1 Thess', '1 Thes'] },
  { id: '2TH', name: '2 Thessalonians', chapters: 3, aliases: ['2 Thess', '2 Thes'] },
  { id: '1TI', name: '1 Timothy', chapters: 6, aliases: ['1 Tim', '1 Tm'] },
  { id: '2TI', name: '2 Timothy', chapters: 4, aliases: ['2 Tim', '2 Tm'] },
  { id: 'TIT', name: 'Titus', chapters: 3, aliases: [] },
  { id: 'PHM', name: 'Philemon', chapters: 1, aliases: ['Philem'] },
  { id: 'HEB', name: 'Hebrews', chapters: 13, aliases: [] },
  { id: 'JAS', name: 'James', chapters: 5, aliases: ['Jm'] },
  { id: '1PE', name: '1 Peter', chapters: 5, aliases: ['1 Pet', '1 Pt'] },
  { id: '2PE', name: '2 Peter', chapters: 3, aliases: ['2 Pet', '2 Pt'] },
  { id: '1JN', name: '1 John', chapters: 5, aliases: [] },
  { id: '2JN', name: '2 John', chapters: 1, aliases: [] },
  { id: '3JN', name: '3 John', chapters: 1, aliases: [] },
  { id: 'JUD', name: 'Jude', chapters: 1, aliases: [] },
  { id: 'REV', name: 'Revelation', chapters: 22, aliases: ['Re', 'Rv', 'Revelations'] },
] as const satisfies readonly Book[];

export type BookId = (typeof BOOKS)[number]['id'];

/** An entry of BOOKS, with its literal code. */
export type CanonBook = (typeof BOOKS)[number];
