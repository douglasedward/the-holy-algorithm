"""The Holy Algorithm open dataset: its four CSV tables, parsed strictly, and its output.

The dataset (Zenodo, CC BY 4.0) keys verses by display strings such as "Proverbs 3:5-6".
`lamp validate` resolves each one to OSIS IDs against the text (see lamp/validate.py);
this module reads the tables and defines what is written.
"""

import csv
import io
import re
from dataclasses import dataclass
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, PositiveInt, StringConstraints, ValidationError

from lamp.refs import BOOKS
from lamp.sources import Dataset


class DatasetError(Exception):
    """A table that doesn't match the dataset's documented format. The run stops."""


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


Text = Annotated[str, StringConstraints(min_length=1)]
PageUrl = Annotated[str, StringConstraints(pattern=r"^https://holyalgorithm\.app/\S+$")]


# --- Rows as published (CODEBOOK.md) ------------------------------------------------------


class TopicRow(_Model):
    topic: Text
    question: Text
    answer: Text
    """Cites the verses it relies on in its prose."""
    verse_count: PositiveInt
    url: PageUrl


class TopicVerseRow(_Model):
    topic: Text
    position: PositiveInt
    reference: Text


class VerseMeaningRow(_Model):
    reference: Text
    meaning: Text
    takeaway: Text
    url: PageUrl


class DevotionalRow(_Model):
    day: PositiveInt
    title: Text
    reference: Text
    meaning: Text
    question: Text
    prayer: Text
    url: PageUrl


@dataclass(frozen=True, slots=True)
class Tables:
    """The four tables in file order, each row checked against its model."""

    topics: list[TopicRow]
    topic_verses: list[TopicVerseRow]
    verse_meanings: list[VerseMeaningRow]
    devotionals: list[DevotionalRow]


def read_table[R: BaseModel](name: str, data: bytes, model: type[R]) -> list[R]:
    """Parse one CSV table: UTF-8, exactly the model's header, one model per row."""
    try:
        rows = list(csv.reader(io.StringIO(data.decode("utf-8"), newline=""), strict=True))
    except (UnicodeDecodeError, csv.Error) as error:
        raise DatasetError(f"{name}: not a valid UTF-8 CSV file: {error}") from error
    header = list(model.model_fields)
    if not rows or rows[0] != header:
        raise DatasetError(f"{name}: expected the header {header}, got {rows[:1]}")
    parsed: list[R] = []
    for number, row in enumerate(rows[1:], start=1):
        if len(row) != len(header):
            raise DatasetError(f"{name} row {number}: {len(row)} fields, expected {len(header)}")
        try:
            parsed.append(model.model_validate(dict(zip(header, row, strict=True))))
        except ValidationError as error:
            raise DatasetError(f"{name} row {number}: {error}") from error
    return parsed


def read_tables(dataset: Dataset, files: dict[str, bytes]) -> Tables:
    """Parse the four tables (by file name) and check they agree with each other."""
    tables = Tables(
        topics=read_table(dataset.topics.name, files[dataset.topics.name], TopicRow),
        topic_verses=read_table(
            dataset.topic_verses.name, files[dataset.topic_verses.name], TopicVerseRow
        ),
        verse_meanings=read_table(
            dataset.verse_meanings.name, files[dataset.verse_meanings.name], VerseMeaningRow
        ),
        devotionals=read_table(
            dataset.devotionals.name, files[dataset.devotionals.name], DevotionalRow
        ),
    )
    check_tables(tables)
    return tables


def check_tables(tables: Tables) -> None:
    """The cross-table rules CODEBOOK.md states: topic names, positions, counts, days."""
    names = [t.topic for t in tables.topics]
    if len(set(names)) != len(names):
        raise DatasetError("topics: a topic name appears more than once")
    positions: dict[str, list[int]] = {name: [] for name in names}
    for row in tables.topic_verses:
        if row.topic not in positions:
            raise DatasetError(f"topic_verses: {row.topic!r} isn't in topics")
        positions[row.topic].append(row.position)
    for topic in tables.topics:
        found = positions[topic.topic]
        if sorted(found) != list(range(1, len(found) + 1)):
            raise DatasetError(f"topic_verses: {topic.topic!r} positions aren't 1..n")
        if len(found) != topic.verse_count:
            raise DatasetError(
                f"topics: {topic.topic!r} says {topic.verse_count} verses, "
                f"topic_verses lists {len(found)}"
            )
    days = sorted(d.day for d in tables.devotionals)
    if days != list(range(1, len(days) + 1)):
        raise DatasetError("devotionals: days aren't 1..n")


# --- Citations in prose ------------------------------------------------------------------

# A book name followed by chapter:verse, optionally a range: "Philippians 4:6-7",
# "1 John 1:9". Book names only (no short aliases), longest first so "1 John" wins over
# "John".
_NAMES = sorted({book.name for book in BOOKS} | {"Psalms", "Song of Songs"}, key=len, reverse=True)
_CITATION = re.compile(
    r"(?<![\w])(?:" + "|".join(re.escape(n) for n in _NAMES) + r")"
    r" \d+:\d+(?:\s*[-–—]\s*\d+(?::\d+)?)?(?![\w:])"
)
_CHAPTER_VERSE = re.compile(r"\d+:\d+")


@dataclass(frozen=True, slots=True)
class Citations:
    found: list[str]
    """The citations, in order of appearance, as written."""
    unrecognized: list[str]
    """Any other "chapter:verse" in the text: a citation the pattern didn't recognize."""


def find_citations(text: str) -> Citations:
    """Find the verse citations in prose, and anything that looks like one but isn't."""
    matches = list(_CITATION.finditer(text))
    covered = [(m.start(), m.end()) for m in matches]
    unrecognized = [
        m.group()
        for m in _CHAPTER_VERSE.finditer(text)
        if not any(start <= m.start() < end for start, end in covered)
    ]
    return Citations(found=[m.group() for m in matches], unrecognized=unrecognized)


# --- Output ------------------------------------------------------------------------------


class VerseRef(_Model):
    """A reference as the dataset writes it, resolved to OSIS IDs.

    `start` and `end` are single verses (equal for one verse), so a verse joins to every
    range that contains it.
    """

    reference: str
    osis: str
    start: str
    end: str


class TopicVerse(_Model):
    position: int
    ref: VerseRef


class Topic(_Model):
    topic: str
    question: str
    answer: str
    citations: list[VerseRef]
    """The verses the answer cites, in order, each once."""
    url: str
    verses: list[TopicVerse]
    """In position order."""


class VerseMeaning(_Model):
    ref: VerseRef
    meaning: str
    takeaway: str
    url: str


class Devotional(_Model):
    day: int
    title: str
    ref: VerseRef
    meaning: str
    question: str
    prayer: str
    url: str


class SourceFile(_Model):
    name: str
    url: str
    sha256: str


class Attribution(_Model):
    title: str
    creator: str
    homepage: str
    version: str
    doi: str
    license: str
    license_url: str
    credit: str
    files: list[SourceFile]

    @classmethod
    def of(cls, dataset: Dataset) -> Self:
        return cls(
            title=dataset.title,
            creator=dataset.creator,
            homepage=dataset.homepage,
            version=dataset.version,
            doi=dataset.doi,
            license=dataset.license,
            license_url=dataset.license_url,
            credit=dataset.credit,
            files=[SourceFile(name=f.name, url=f.url, sha256=f.sha256) for f in dataset.files],
        )


class HolyAlgorithmData(_Model):
    """What `lamp validate` writes to out/holy_algorithm.json once every reference resolves."""

    attribution: Attribution
    topics: list[Topic]
    verse_meanings: list[VerseMeaning]
    devotionals: list[Devotional]
