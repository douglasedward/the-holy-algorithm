"""The normalized Bible text: what `lamp normalize` writes and later steps read."""

from pathlib import Path
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, model_validator

from lamp.sources import Translation


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Verse(_Model):
    """One verse. A verse the translation omits has `omitted` set and no text, never ''."""

    osis: str
    text: str | None = None
    omitted: bool = False

    @model_validator(mode="after")
    def _text_xor_omitted(self) -> Self:
        if self.omitted and self.text is not None:
            raise ValueError(f"{self.osis}: an omitted verse has no text")
        if not self.omitted and not self.text:
            raise ValueError(f"{self.osis}: a verse needs text, or omitted=True")
        return self


class Chapter(_Model):
    osis: str
    superscription: str | None = None
    """A Psalm's title ("A Psalm of David."), kept out of verse 1."""
    verses: list[Verse]


class Book(_Model):
    id: str
    name: str
    chapters: list[Chapter]


class SourceInfo(_Model):
    provider: Literal["helloao"]
    id: str
    url: str
    sha256: str


class Remap(_Model):
    """A verse moved to KJV versification: the source's numbering, then ours."""

    source: str
    target: str


class Erratum(_Model):
    """A stray space deleted from a verse: the published snippet, then the fixed one."""

    osis: str
    published: str
    fixed: str


class BibleText(_Model):
    translation: Translation
    name: str
    source: SourceInfo
    remaps: list[Remap]
    errata: list[Erratum]
    books: list[Book]


def write_bible(text: BibleText, path: Path) -> None:
    """Write one translation as UTF-8 JSON. The same text always gives the same bytes."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text.model_dump_json() + "\n", "utf-8")


def read_bible(path: Path) -> BibleText:
    return BibleText.model_validate_json(path.read_bytes())
