"""The Bible as table rows: what `lamp load` writes to Postgres and `lamp build-bible-db`
writes to SQLite. Both stores get the same rows, so the app, the API and the MCP server
read the same text.

The Postgres tables are defined in apps/api/src/db/schema.ts (drizzle). TABLES lists
their columns in schema order; `lamp load` checks the live database against it.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, ConfigDict

from lamp.bible import BibleText
from lamp.refs import BOOKS, parse_osis
from lamp.sources import Translation

# The Old Testament is the first 39 books of the canon.
OLD_TESTAMENT_BOOKS = 39


class RowsError(Exception):
    """The texts can't be turned into one consistent set of rows."""


class _Row(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class TranslationRow(_Row):
    id: Translation
    name: str
    source_provider: str
    source_id: str
    source_url: str
    source_sha256: str


class BookRow(_Row):
    id: str
    position: int
    name: str
    testament: Literal["OT", "NT"]
    chapters: int


class ChapterRow(_Row):
    translation_id: Translation
    book_id: str
    chapter: int
    osis: str
    verse_count: int
    superscription: str | None


class VerseRow(_Row):
    translation_id: Translation
    book_id: str
    chapter: int
    verse: int
    osis: str
    text: str | None
    omitted: bool


@dataclass(frozen=True, slots=True)
class Table:
    name: str
    columns: tuple[str, ...]
    """In schema order."""
    key: tuple[str, ...]
    """The primary key."""


# Parents before children: the order to insert in (and the reverse to delete in).
TABLES: tuple[Table, ...] = (
    Table(
        "translations",
        ("id", "name", "source_provider", "source_id", "source_url", "source_sha256"),
        ("id",),
    ),
    Table("books", ("id", "position", "name", "testament", "chapters"), ("id",)),
    Table(
        "chapters",
        ("translation_id", "book_id", "chapter", "osis", "verse_count", "superscription"),
        ("translation_id", "book_id", "chapter"),
    ),
    Table(
        "verses",
        ("translation_id", "book_id", "chapter", "verse", "osis", "text", "omitted"),
        ("translation_id", "book_id", "chapter", "verse"),
    ),
)

Row = TranslationRow | BookRow | ChapterRow | VerseRow


@dataclass(frozen=True, slots=True)
class BibleRows:
    """Every row, in a fixed order: translations as given, then canonical order."""

    translations: tuple[TranslationRow, ...]
    books: tuple[BookRow, ...]
    chapters: tuple[ChapterRow, ...]
    verses: tuple[VerseRow, ...]

    def table(self, name: str) -> Sequence[Row]:
        tables: dict[str, Sequence[Row]] = {
            "translations": self.translations,
            "books": self.books,
            "chapters": self.chapters,
            "verses": self.verses,
        }
        return tables[name]


def values(table: Table, row: BaseModel) -> tuple[object, ...]:
    """A row's values in the table's column order."""
    data = row.model_dump()
    return tuple(data[column] for column in table.columns)


def book_rows() -> tuple[BookRow, ...]:
    return tuple(
        BookRow(
            id=book.id,
            position=position,
            name=book.name,
            testament="OT" if position <= OLD_TESTAMENT_BOOKS else "NT",
            chapters=book.chapters,
        )
        for position, book in enumerate(BOOKS, start=1)
    )


def bible_rows(texts: Sequence[BibleText]) -> BibleRows:
    """The rows for these translations, which must share one set of verse keys.

    `lamp normalize` aligns them to KJV versification, so every translation has the same
    chapters and verses; a verse one lacks is an omitted row, never a missing one.
    """
    if len({t.translation for t in texts}) != len(texts):
        raise RowsError("each translation may appear only once")

    translations: list[TranslationRow] = []
    chapters: list[ChapterRow] = []
    verses: list[VerseRow] = []
    keys: dict[Translation, list[str]] = {}
    for text in texts:
        translations.append(
            TranslationRow(
                id=text.translation,
                name=text.name,
                source_provider=text.source.provider,
                source_id=text.source.id,
                source_url=text.source.url,
                source_sha256=text.source.sha256,
            )
        )
        osis_ids = keys.setdefault(text.translation, [])
        for book in text.books:
            for chapter in book.chapters:
                number = parse_osis(chapter.osis).start.chapter
                chapters.append(
                    ChapterRow(
                        translation_id=text.translation,
                        book_id=book.id,
                        chapter=number,
                        osis=chapter.osis,
                        verse_count=len(chapter.verses),
                        superscription=chapter.superscription,
                    )
                )
                for verse in chapter.verses:
                    point = parse_osis(verse.osis).start
                    if point.chapter != number or point.verse is None:
                        raise RowsError(f"{text.translation}: {verse.osis} isn't in {chapter.osis}")
                    osis_ids.append(verse.osis)
                    verses.append(
                        VerseRow(
                            translation_id=text.translation,
                            book_id=book.id,
                            chapter=number,
                            verse=point.verse,
                            osis=verse.osis,
                            text=verse.text,
                            omitted=verse.omitted,
                        )
                    )

    if len({tuple(ids) for ids in keys.values()}) > 1:
        raise RowsError(
            "translations have different verse keys: run `uv run lamp normalize`, which "
            "aligns them to KJV versification"
        )
    return BibleRows(
        translations=tuple(translations),
        books=book_rows(),
        chapters=tuple(chapters),
        verses=tuple(verses),
    )
