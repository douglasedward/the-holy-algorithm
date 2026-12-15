"""A small aligned Bible for the load and bible.db tests: pipeline output, not hand text.

It normalizes three raw helloao fixture chapters in every translation, then aligns them as
`lamp normalize` does: Psalm 3 (a superscription), Acts 8 (8:37 omitted in BSB and WEB)
and Philippians 4 (the golden chapter).
"""

from functools import cache

from lamp.bible import BibleText, Book, SourceInfo
from lamp.normalize import align, normalize_chapter
from lamp.refs import BOOKS
from lamp.sources import SOURCES
from tests.helloao_fixtures import raw_chapter

SAMPLE_CHAPTERS: tuple[tuple[str, int], ...] = (("PSA", 3), ("ACT", 8), ("PHP", 4))


@cache
def sample_texts() -> tuple[BibleText, ...]:
    texts = []
    for source in SOURCES:
        books = [
            Book(
                id=book.id,
                name=book.name,
                chapters=[
                    normalize_chapter(book.id, raw_chapter(source.helloao_id, book.id, number))
                    for book_id, number in SAMPLE_CHAPTERS
                    if book_id == book.id
                ],
            )
            for book in BOOKS
            if any(book_id == book.id for book_id, _ in SAMPLE_CHAPTERS)
        ]
        texts.append(
            BibleText(
                translation=source.translation,
                name=source.name,
                source=SourceInfo(
                    provider="helloao", id=source.helloao_id, url=source.url, sha256=source.sha256
                ),
                remaps=[],
                errata=[],
                books=books,
            )
        )
    sample = {f"{b}.{n}." for b, n in SAMPLE_CHAPTERS}
    omitted = {
        s.translation: frozenset(o for o in s.omitted if any(o.startswith(p) for p in sample))
        for s in SOURCES
    }
    return tuple(align(texts, omitted))
