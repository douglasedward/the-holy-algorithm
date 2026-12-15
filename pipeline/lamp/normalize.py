"""`lamp normalize`: helloao records to OSIS-keyed verses, one line of text per verse."""

import re
from collections.abc import Iterable, Mapping, Sequence

from lamp.bible import BibleText, Book, Chapter, Erratum, Remap, SourceInfo, Verse
from lamp.helloao import Complete, RawChapter, SubtitleBlock, TextItem, VerseBlock
from lamp.refs import BOOKS, Point, Ref, format_osis, parse_osis
from lamp.sources import Source, Translation


class NormalizeError(Exception):
    """Source data that doesn't fit the normalization rules. The run stops."""


# --- Verse text -----------------------------------------------------------------------

# Typesetting marks in the sources, not words: BSB's bracketed quote artifact (as in
# Matthew 6:34) and KJV's paragraph pilcrows.
_ARTIFACTS = re.compile(r"\[’’\]|¶\s*")
_CLOSING = tuple("?,.;:!)”’—")
_OPENING = tuple("“‘(")


def _clean(text: str) -> str:
    return _ARTIFACTS.sub("", text)


def _needs_space(before: str, piece: str) -> bool:
    if not before or before.endswith(_OPENING):
        return False
    # A piece like "— and" was a spaced dash in the source; "—and" or "?" attach.
    return piece.startswith("— ") or not piece.startswith(_CLOSING)


def join_pieces(pieces: Iterable[str]) -> str:
    """Join trimmed pieces with single spaces, inferring where no space belongs.

    helloao trims every piece and splits text at footnotes and poetry lines, so the
    spacing between pieces is not in the source and has to be inferred.
    """
    out = ""
    for piece in map(_clean, pieces):
        if piece.strip():
            out += (" " if _needs_space(out, piece) else "") + piece
    return " ".join(out.split())


def verse_text(block: VerseBlock, *, drop_descriptive: bool = False) -> str:
    """The verse as one line: footnotes, line breaks and inline headings dropped.

    In the Psalms, descriptive items are superscriptions or acrostic letters, never verse
    text, so the caller drops them there.
    """
    pieces: list[str] = []
    for item in block.content:
        if isinstance(item, str):
            pieces.append(item)
        elif isinstance(item, TextItem) and not (drop_descriptive and item.descriptive):
            pieces.append(item.text)
    return join_pieces(pieces)


# --- Chapters -------------------------------------------------------------------------

# BSB marks the five books of the Psalter ("Psalms 1–41") with the same block type as a
# superscription. Psalm 119 has no superscription; its subtitle and descriptive items
# are the acrostic letters (ALEPH, BETH…), which are headings.
_PSALTER_HEADING = re.compile(r"Psalms \d+–\d+")
_ACROSTIC_PSALM = 119


def chapter_osis(book_id: str, chapter: int) -> str:
    return format_osis(Ref(book_id, Point(chapter, None), Point(chapter, None)))


def verse_osis(book_id: str, chapter: int, verse: int) -> str:
    return format_osis(Ref(book_id, Point(chapter, verse), Point(chapter, verse)))


def _leading_descriptive(block: VerseBlock) -> list[str]:
    """The descriptive pieces before a verse's first words."""
    lead: list[str] = []
    for item in block.content:
        if isinstance(item, str):
            break
        if isinstance(item, TextItem):
            if not item.descriptive:
                break
            lead.append(item.text)
    return lead


def _descriptive_count(block: VerseBlock) -> int:
    return sum(1 for i in block.content if isinstance(i, TextItem) and i.descriptive)


def normalize_chapter(book_id: str, raw: RawChapter) -> Chapter:
    """One chapter's verses and superscription.

    A verse with no text is marked omitted. A verse number the source skips is left out
    here; alignment across translations adds it as omitted.
    """
    osis = chapter_osis(book_id, raw.number)
    psalm = book_id == "PSA"
    acrostic = psalm and raw.number == _ACROSTIC_PSALM
    superscriptions: list[str] = []
    verses: list[Verse] = []
    last = 0

    for block in raw.content:
        if isinstance(block, SubtitleBlock):
            text = join_pieces(p for p in block.content if isinstance(p, str))
            if not psalm or verses:
                raise NormalizeError(f"{osis}: unexpected subtitle {text!r}")
            if not acrostic and not _PSALTER_HEADING.fullmatch(text):
                superscriptions.append(text)
        elif isinstance(block, VerseBlock):
            if block.number <= last:
                raise NormalizeError(f"{osis}: verse {block.number} after verse {last}")
            last = block.number
            if psalm and not acrostic:
                lead = _leading_descriptive(block) if block.number == 1 else []
                if _descriptive_count(block) != len(lead):
                    raise NormalizeError(f"{osis}:{block.number}: unexpected descriptive text")
                if lead:
                    superscriptions.append(join_pieces(lead))
            text = verse_text(block, drop_descriptive=psalm)
            vid = verse_osis(book_id, raw.number, block.number)
            verses.append(Verse(osis=vid, text=text) if text else Verse(osis=vid, omitted=True))

    if len(superscriptions) > 1:
        raise NormalizeError(f"{osis}: more than one superscription {superscriptions!r}")
    superscription = superscriptions[0] if superscriptions else None
    return Chapter(osis=osis, superscription=superscription, verses=verses)


# --- Translations ---------------------------------------------------------------------


def _verse_number(verse: Verse) -> int:
    number = parse_osis(verse.osis).start.verse
    assert number is not None
    return number


def _sorted(verses: Iterable[Verse]) -> list[Verse]:
    return sorted(verses, key=_verse_number)


def apply_remaps(chapters: Sequence[Chapter], remaps: Iterable[tuple[str, str]]) -> list[Chapter]:
    """Move verses from the source's numbering to KJV versification.

    The source verse must have text, and the target must be missing or omitted.
    """
    verses = {c.osis: {v.osis: v for v in c.verses} for c in chapters}
    for source, target in remaps:
        src, dst = parse_osis(source), parse_osis(target)
        src_chapter = verses[chapter_osis(src.book, src.start.chapter)]
        dst_chapter = verses[chapter_osis(dst.book, dst.start.chapter)]
        moving = src_chapter.pop(source, None)
        if moving is None or moving.text is None:
            raise NormalizeError(f"remap {source} -> {target}: {source} has no text")
        existing = dst_chapter.get(target)
        if existing is not None and not existing.omitted:
            raise NormalizeError(f"remap {source} -> {target}: {target} already has text")
        dst_chapter[target] = Verse(osis=target, text=moving.text)
    return [c.model_copy(update={"verses": _sorted(verses[c.osis].values())}) for c in chapters]


def only_deletes_whitespace(published: str, fixed: str) -> bool:
    """Whether `fixed` is `published` with some whitespace deleted, and nothing else."""
    if fixed == published:
        return False
    rest = iter(fixed)
    pending = next(rest, None)
    for char in published:
        if char == pending:
            pending = next(rest, None)
        elif not char.isspace():
            return False
    return pending is None


def apply_errata(
    chapters: Sequence[Chapter], errata: Iterable[tuple[str, str, str]]
) -> list[Chapter]:
    """Delete the pinned stray spaces (see Source.errata in lamp/sources.py).

    Each fix may only delete whitespace, and its snippet must occur exactly once in the
    verse's text.
    """
    verses = {v.osis: v for c in chapters for v in c.verses}
    for osis, published, fixed in errata:
        if not only_deletes_whitespace(published, fixed):
            raise NormalizeError(f"erratum {osis}: {published!r} -> {fixed!r} isn't whitespace")
        verse = verses.get(osis)
        text = verse.text if verse is not None else None
        count = text.count(published) if text is not None else 0
        if text is None or count != 1:
            found = "isn't in the text" if count == 0 else f"occurs {count} times"
            raise NormalizeError(
                f"erratum {osis}: {published!r} {found}; review the errata in lamp/sources.py"
            )
        verses[osis] = Verse(osis=osis, text=text.replace(published, fixed))
    return [c.model_copy(update={"verses": [verses[v.osis] for v in c.verses]}) for c in chapters]


def normalize_translation(source: Source, complete: Complete) -> BibleText:
    """One translation: the 66-book canon, its chapters, and its versification remaps."""
    ids = [b.id for b in complete.books]
    canon = [b.id for b in BOOKS]
    if ids != canon:
        missing = [b for b in canon if b not in ids]
        extra = [b for b in ids if b not in canon]
        raise NormalizeError(
            f"{source.translation}: books differ from the 66-book canon "
            f"(missing {missing}, extra {extra}, or out of order)"
        )

    books: list[Book] = []
    for book, raw in zip(BOOKS, complete.books, strict=True):
        numbers = [c.chapter.number for c in raw.chapters]
        if numbers != list(range(1, book.chapters + 1)):
            raise NormalizeError(
                f"{source.translation} {book.id}: {len(numbers)} chapters, "
                f"the canon has {book.chapters}"
            )
        chapters = [normalize_chapter(book.id, c.chapter) for c in raw.chapters]
        remaps = [r for r in source.remaps if parse_osis(r[0]).book == book.id]
        errata = [e for e in source.errata if parse_osis(e[0]).book == book.id]
        chapters = apply_errata(apply_remaps(chapters, remaps), errata)
        books.append(Book(id=book.id, name=book.name, chapters=chapters))

    return BibleText(
        translation=source.translation,
        name=source.name,
        source=SourceInfo(
            provider="helloao", id=source.helloao_id, url=source.url, sha256=source.sha256
        ),
        remaps=[Remap(source=s, target=t) for s, t in source.remaps],
        errata=[Erratum(osis=o, published=p, fixed=f) for o, p, f in source.errata],
        books=books,
    )


def _chapters(text: BibleText) -> list[Chapter]:
    return [c for b in text.books for c in b.chapters]


def align(
    texts: Sequence[BibleText], omitted: Mapping[Translation, frozenset[str]]
) -> list[BibleText]:
    """Give every translation the same verse keys, adding the ones it lacks as omitted.

    Each translation's omitted verses must match its pinned list exactly, and the
    translations must agree on which Psalms have a superscription.
    """
    keys: dict[str, set[str]] = {}
    for text in texts:
        for chapter in _chapters(text):
            keys.setdefault(chapter.osis, set()).update(v.osis for v in chapter.verses)

    aligned: list[BibleText] = []
    for text in texts:
        books: list[Book] = []
        for book in text.books:
            chapters: list[Chapter] = []
            for chapter in book.chapters:
                have = {v.osis for v in chapter.verses}
                added = [Verse(osis=o, omitted=True) for o in keys[chapter.osis] - have]
                chapters.append(
                    chapter.model_copy(update={"verses": _sorted([*chapter.verses, *added])})
                )
            books.append(book.model_copy(update={"chapters": chapters}))
        result = text.model_copy(update={"books": books})

        found = {v.osis for c in _chapters(result) for v in c.verses if v.omitted}
        expected = omitted[text.translation]
        if found != expected:
            raise NormalizeError(
                f"{text.translation}: omitted verses differ from the pinned list in "
                f"lamp/sources.py: unexpected {sorted(found - expected)}, "
                f"now present {sorted(expected - found)}"
            )
        aligned.append(result)

    titled = {t.translation: {c.osis for c in _chapters(t) if c.superscription} for t in texts}
    if len({frozenset(s) for s in titled.values()}) > 1:
        union = set().union(*titled.values())
        gaps = {t: sorted(union - s) for t, s in titled.items() if union - s}
        raise NormalizeError(f"translations disagree on which Psalms have a superscription: {gaps}")
    return aligned
