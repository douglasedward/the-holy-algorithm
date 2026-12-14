"""Pydantic models for helloao's complete.json (https://bible.helloao.org/docs/).

Content (blocks and verse items) is modeled strictly, with unknown fields and block types
rejected, so an upstream format change fails the run instead of leaking into verse text.
Metadata we don't use (audio links, book titles) is ignored.
"""

from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class _Loose(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True)


# --- Items inside a verse --------------------------------------------------------------


class TextItem(_Strict):
    text: str
    poem: int | None = None
    wordsOfJesus: bool | None = None
    descriptive: bool | None = None
    """A descriptive title (USFM \\d): a Psalm superscription, or an acrostic letter."""


class NoteItem(_Strict):
    noteId: int


class LineBreakItem(_Strict):
    lineBreak: Literal[True]
    paragraph: str | None = None


class HeadingItem(_Strict):
    heading: str
    """A heading inside a verse, such as a speaker label in the Song of Songs."""


VerseItem = str | TextItem | NoteItem | LineBreakItem | HeadingItem


# --- Chapter blocks --------------------------------------------------------------------


class VerseBlock(_Strict):
    type: Literal["verse"]
    number: int
    content: list[VerseItem]


class HeadingBlock(_Strict):
    type: Literal["heading"]
    content: list[str]


class SubtitleBlock(_Strict):
    """USFM \\d before a Psalm's first verse: a superscription, or a Psalter book heading."""

    type: Literal["hebrew_subtitle"]
    content: list[str | NoteItem]


class LineBreakBlock(_Strict):
    type: Literal["line_break"]
    paragraph: str | None = None


Block = Annotated[
    VerseBlock | HeadingBlock | SubtitleBlock | LineBreakBlock, Field(discriminator="type")
]


class RawChapter(_Loose):
    number: int
    content: list[Block]


class ChapterEntry(_Loose):
    chapter: RawChapter


class RawBook(_Loose):
    id: str
    numberOfChapters: int
    chapters: list[ChapterEntry]


class TranslationInfo(_Loose):
    id: str
    name: str


class Complete(_Loose):
    translation: TranslationInfo
    books: list[RawBook]


def parse_complete(data: bytes) -> Complete:
    return Complete.model_validate_json(data)


def load_complete(path: Path) -> Complete:
    return parse_complete(path.read_bytes())
