"""Helpers for the raw helloao chapter fixtures (see tests/fixtures/slice_helloao.py)."""

from functools import cache
from pathlib import Path
from typing import Any

from lamp.helloao import Complete, RawChapter, VerseBlock, load_complete

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "helloao"

HELLOAO_IDS = ("BSB", "eng_kjv", "ENGWEBP")


@cache
def fixture(helloao_id: str) -> Complete:
    return load_complete(FIXTURES / f"{helloao_id}.json")


def raw_chapter(helloao_id: str, book_id: str, number: int) -> RawChapter:
    book = next(b for b in fixture(helloao_id).books if b.id == book_id)
    return next(c.chapter for c in book.chapters if c.chapter.number == number)


def raw_verse(helloao_id: str, book_id: str, chapter: int, verse: int) -> VerseBlock:
    return next(
        block
        for block in raw_chapter(helloao_id, book_id, chapter).content
        if isinstance(block, VerseBlock) and block.number == verse
    )


def verse_block(*items: Any) -> VerseBlock:
    """A synthetic verse, for rules tested with placeholder words rather than Bible text."""
    return VerseBlock.model_validate({"type": "verse", "number": 1, "content": list(items)})
