"""OSIS-style references with USFM book codes: parsing, formatting, ranges and containment.

The Python twin of @lamp/shared/refs (packages/shared/src/refs). Both are tested against
fixtures/refs.json, so they accept, reject and format the same input the same way. See
"Reference IDs" in context/architecture.md.
"""

import math
import re
from dataclasses import dataclass
from typing import Literal

RefErrorCode = Literal[
    "syntax",
    "unknown_book",
    "chapter_out_of_range",
    "verse_out_of_range",
    "reversed_range",
    "cross_book_range",
]


class RefError(ValueError):
    """A reference that can't be parsed; `code` names the failure kind."""

    def __init__(self, code: RefErrorCode, text: str) -> None:
        super().__init__(f"Invalid reference ({code}): {text!r}")
        self.code: RefErrorCode = code
        self.text = text


@dataclass(frozen=True, slots=True)
class Book:
    id: str
    name: str
    """Display name, as used in references ("Psalm 23:1")."""
    chapters: int
    aliases: tuple[str, ...]
    """Other accepted spellings, beyond the code and the name."""


# The 66-book Protestant canon in canonical order, keyed by USFM book code (the codes
# helloao uses). Chapter counts agree across BSB, KJV and WEB. Mirrored in
# packages/shared/src/refs/books.ts; fixtures/refs.json holds the same table and both
# test suites check against it, so edit all three together.
BOOKS: tuple[Book, ...] = (
    Book("GEN", "Genesis", 50, ("Ge", "Gn")),
    Book("EXO", "Exodus", 40, ("Exod", "Ex")),
    Book("LEV", "Leviticus", 27, ("Lv",)),
    Book("NUM", "Numbers", 36, ("Nm", "Nb")),
    Book("DEU", "Deuteronomy", 34, ("Deut", "Dt")),
    Book("JOS", "Joshua", 24, ("Josh", "Jsh")),
    Book("JDG", "Judges", 21, ("Judg", "Jg")),
    Book("RUT", "Ruth", 4, ("Rth", "Ru")),
    Book("1SA", "1 Samuel", 31, ("1 Sam", "1 Sm")),
    Book("2SA", "2 Samuel", 24, ("2 Sam", "2 Sm")),
    Book("1KI", "1 Kings", 22, ("1 Kgs", "1 Kgdms")),
    Book("2KI", "2 Kings", 25, ("2 Kgs", "2 Kgdms")),
    Book("1CH", "1 Chronicles", 29, ("1 Chr", "1 Chron")),
    Book("2CH", "2 Chronicles", 36, ("2 Chr", "2 Chron")),
    Book("EZR", "Ezra", 10, ()),
    Book("NEH", "Nehemiah", 13, ()),
    Book("EST", "Esther", 10, ("Esth",)),
    Book("JOB", "Job", 42, ("Jb",)),
    Book("PSA", "Psalm", 150, ("Psalms", "Ps", "Pss")),
    Book("PRO", "Proverbs", 31, ("Prov", "Prv", "Pr")),
    Book("ECC", "Ecclesiastes", 12, ("Eccl", "Eccles", "Qoh")),
    Book("SNG", "Song of Solomon", 8, ("Song of Songs", "Song", "Sg", "Canticles")),
    Book("ISA", "Isaiah", 66, ("Is",)),
    Book("JER", "Jeremiah", 52, ("Jr",)),
    Book("LAM", "Lamentations", 5, ("La",)),
    Book("EZK", "Ezekiel", 48, ("Ezek", "Eze")),
    Book("DAN", "Daniel", 12, ("Dn",)),
    Book("HOS", "Hosea", 14, ("Ho",)),
    Book("JOL", "Joel", 3, ("Jl",)),
    Book("AMO", "Amos", 9, ("Am",)),
    Book("OBA", "Obadiah", 1, ("Obad", "Ob")),
    Book("JON", "Jonah", 4, ("Jnh",)),
    Book("MIC", "Micah", 7, ("Mi",)),
    Book("NAM", "Nahum", 3, ("Nah", "Na")),
    Book("HAB", "Habakkuk", 3, ("Hb",)),
    Book("ZEP", "Zephaniah", 3, ("Zeph", "Zp")),
    Book("HAG", "Haggai", 2, ("Hg",)),
    Book("ZEC", "Zechariah", 14, ("Zech", "Zc")),
    Book("MAL", "Malachi", 4, ("Ml",)),
    Book("MAT", "Matthew", 28, ("Matt", "Mt")),
    Book("MRK", "Mark", 16, ("Mk",)),
    Book("LUK", "Luke", 24, ("Lk",)),
    Book("JHN", "John", 21, ("Jn",)),
    Book("ACT", "Acts", 28, ("Ac",)),
    Book("ROM", "Romans", 16, ("Rm",)),
    Book("1CO", "1 Corinthians", 16, ("1 Cor",)),
    Book("2CO", "2 Corinthians", 13, ("2 Cor",)),
    Book("GAL", "Galatians", 6, ("Ga",)),
    Book("EPH", "Ephesians", 6, ("Ephes",)),
    Book("PHP", "Philippians", 4, ("Phil",)),
    Book("COL", "Colossians", 4, ()),
    Book("1TH", "1 Thessalonians", 5, ("1 Thess", "1 Thes")),
    Book("2TH", "2 Thessalonians", 3, ("2 Thess", "2 Thes")),
    Book("1TI", "1 Timothy", 6, ("1 Tim", "1 Tm")),
    Book("2TI", "2 Timothy", 4, ("2 Tim", "2 Tm")),
    Book("TIT", "Titus", 3, ()),
    Book("PHM", "Philemon", 1, ("Philem",)),
    Book("HEB", "Hebrews", 13, ()),
    Book("JAS", "James", 5, ("Jm",)),
    Book("1PE", "1 Peter", 5, ("1 Pet", "1 Pt")),
    Book("2PE", "2 Peter", 3, ("2 Pet", "2 Pt")),
    Book("1JN", "1 John", 5, ()),
    Book("2JN", "2 John", 1, ()),
    Book("3JN", "3 John", 1, ()),
    Book("JUD", "Jude", 1, ()),
    Book("REV", "Revelation", 22, ("Re", "Rv", "Revelations")),
)


@dataclass(frozen=True, slots=True)
class Point:
    """A chapter (`verse` None) or a verse within a book."""

    chapter: int
    verse: int | None


@dataclass(frozen=True, slots=True)
class Ref:
    """A verse, chapter or range within one book.

    A single verse or chapter has `start` equal to `end`. Both ends always have the same
    granularity.
    """

    book: str
    start: Point
    end: Point


# --- Book lookup ---------------------------------------------------------------------


def _name_key(name: str) -> str:
    """Lowercase, roman-numeral prefixes as digits, no periods or whitespace: "I Jn." -> "1jn"."""
    key = re.sub(r"^(i{1,3})\s+", lambda m: f"{len(m.group(1))} ", name.lower())
    return re.sub(r"[.\s]", "", key)


_BY_ID: dict[str, Book] = {book.id: book for book in BOOKS}
_BY_NAME: dict[str, Book] = {
    _name_key(name): book for book in BOOKS for name in (book.id, book.name, *book.aliases)
}


def book_by_id(book_id: str) -> Book | None:
    """The book with this exact USFM code, or None."""
    return _BY_ID.get(book_id)


def book_by_name(name: str) -> Book | None:
    """The book a person's spelling names (code, name or alias), or None."""
    return _BY_NAME.get(_name_key(name))


# --- Building refs -------------------------------------------------------------------


def _chapter(chapter: int) -> Point:
    return Point(chapter, None)


def _verse(chapter: int, verse: int) -> Point:
    return Point(chapter, verse)


def _order(point: Point) -> tuple[int, int]:
    """Sort key for points of the same granularity."""
    return (point.chapter, 0 if point.verse is None else point.verse)


def _make_ref(book: Book, start: Point, end: Point, text: str) -> Ref:
    """Check bounds and order, then build the Ref (syntax and the book are already checked)."""
    for point in (start, end):
        if not 1 <= point.chapter <= book.chapters:
            raise RefError("chapter_out_of_range", text)
        if point.verse is not None and point.verse < 1:
            raise RefError("verse_out_of_range", text)
    if _order(start) > _order(end):
        raise RefError("reversed_range", text)
    return Ref(book.id, start, end)


# --- Stored IDs ----------------------------------------------------------------------

# Canonical form only: BOOK.C[.V][-BOOK.C[.V]], ASCII digits, no leading zeros. Zero
# itself passes the syntax check so it can be reported as out of range.
_NUMBER = r"(0|[1-9][0-9]*)"
_POINT = rf"([0-9A-Za-z]+)\.{_NUMBER}(?:\.{_NUMBER})?"
_OSIS = re.compile(rf"{_POINT}(?:-{_POINT})?")


def parse_osis(text: str) -> Ref:
    """Parse a stored ID (`PHP.4.6`, `PHP.4.6-PHP.4.7`, `PSA.23`), canonical form only."""
    match = _OSIS.fullmatch(text)
    if not match:
        raise RefError("syntax", text)
    start_book, start_chapter, start_verse, end_book, end_chapter, end_verse = match.groups()

    is_range = end_book is not None
    if is_range and (start_verse is None) != (end_verse is None):
        raise RefError("syntax", text)

    book = book_by_id(start_book)
    if book is None:
        raise RefError("unknown_book", text)
    if is_range:
        if book_by_id(end_book) is None:
            raise RefError("unknown_book", text)
        if end_book != start_book:
            raise RefError("cross_book_range", text)

    start = _point(start_chapter, start_verse)
    end = _point(end_chapter, end_verse) if is_range else start
    ref = _make_ref(book, start, end, text)
    if is_range and start == end:
        raise RefError("syntax", text)
    return ref


def format_osis(ref: Ref) -> str:
    """The canonical stored ID for a reference."""
    start = f"{ref.book}.{_point_id(ref.start)}"
    return start if ref.start == ref.end else f"{start}-{ref.book}.{_point_id(ref.end)}"


def _point(chapter: str, verse: str | None) -> Point:
    return Point(int(chapter), None if verse is None else int(verse))


def _point_id(point: Point) -> str:
    return str(point.chapter) if point.verse is None else f"{point.chapter}.{point.verse}"


# --- References as people write them ----------------------------------------------------

# "<book> [C[:V]][-C[:V]]". The book is a name, alias or USFM code, optionally with a
# numeral prefix (1, 2, 3, I, II, III). ASCII letters only.
_REF_NUMBER = r"([0-9]+)"
_SEP = r"\s*[:.]\s*"
_DASH = r"\s*[-\u2013\u2014]\s*"
_BOOK = r"((?:[1-3]|[Ii]{1,3})?\s*[A-Za-z][A-Za-z.\s]*?)"
_REFERENCE = re.compile(
    rf"\s*{_BOOK}\s*(?:{_REF_NUMBER}(?:{_SEP}{_REF_NUMBER})?"
    rf"(?:{_DASH}{_REF_NUMBER}(?:{_SEP}{_REF_NUMBER})?)?)?\s*"
)


def parse_reference(text: str) -> Ref:
    """Parse a reference as people write it.

    For example "Philippians 4:6-7", "Ps 23", "1 Jn 1:9" or "Isaiah 52:13–53:12". In a
    one-chapter book a bare number is a verse ("Jude 24") and the bare name is the whole
    book ("Jude").
    """
    match = _REFERENCE.fullmatch(text)
    if not match:
        raise RefError("syntax", text)
    name, *numbers = match.groups()

    book = book_by_name(name)
    if book is None:
        raise RefError("unknown_book", text)

    a, b, c, d = (None if n is None else int(n) for n in numbers)
    span = _span(book.chapters == 1, a, b, c, d)
    if span is None:
        raise RefError("syntax", text)
    return _make_ref(book, span[0], span[1], text)


def _span(
    one_chapter: bool, a: int | None, b: int | None, c: int | None, d: int | None
) -> tuple[Point, Point] | None:
    """Read "a[:b][-c[:d]]" into start and end points, or None if the shape is invalid."""
    if a is None:
        return (_chapter(1), _chapter(1)) if one_chapter else None
    if b is None:
        if d is not None:
            return None  # "John 3-4:2" mixes a chapter and a verse
        last = a if c is None else c
        if one_chapter:
            return _verse(1, a), _verse(1, last)
        return _chapter(a), _chapter(last)
    if c is None:
        return _verse(a, b), _verse(a, b)
    return (_verse(a, b), _verse(a, c)) if d is None else (_verse(a, b), _verse(c, d))


def format_reference(ref: Ref) -> str:
    """The display form: "Philippians 4:6–7", "Psalms 23–24", "Jude 1:24"."""
    book = _BY_ID[ref.book]
    start, end = ref.start, ref.end

    if start.verse is None or end.verse is None:
        if start == end:
            return book.name if book.chapters == 1 else f"{book.name} {start.chapter}"
        # A run of chapters is "Psalms 23–24", while one psalm is "Psalm 23".
        name = "Psalms" if book.id == "PSA" else book.name
        return f"{name} {start.chapter}\u2013{end.chapter}"

    head = f"{book.name} {start.chapter}:{start.verse}"
    if start == end:
        return head
    if start.chapter == end.chapter:
        return f"{head}\u2013{end.verse}"
    return f"{head}\u2013{end.chapter}:{end.verse}"


# --- Containment ---------------------------------------------------------------------


def _lower(point: Point) -> tuple[int, float]:
    return (point.chapter, 0 if point.verse is None else point.verse)


def _upper(point: Point) -> tuple[int, float]:
    # A chapter point spans all its verses: from before verse 1 to after the last.
    return (point.chapter, math.inf if point.verse is None else point.verse)


def contains(outer: Ref, inner: Ref) -> bool:
    """Whether `inner` lies entirely within `outer`, in the same book.

    This is how `PRO.3.5` joins to `PRO.3.5-PRO.3.6`, and a chapter contains its verses.
    """
    return (
        outer.book == inner.book
        and _lower(outer.start) <= _lower(inner.start)
        and _upper(inner.end) <= _upper(outer.end)
    )
