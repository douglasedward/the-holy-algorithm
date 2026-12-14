"""The Holy Algorithm tables: strict CSV parsing, cross-table rules, citations in prose."""

import hashlib
from dataclasses import replace

import pytest

from lamp.holy_algorithm import (
    DatasetError,
    TopicRow,
    TopicVerseRow,
    check_tables,
    find_citations,
    read_table,
)
from lamp.sources import HOLY_ALGORITHM
from tests.validation_fixtures import holy_algorithm_files, real_tables

URL = "https://holyalgorithm.app/x"


def test_the_fixtures_are_the_pinned_upstream_bytes() -> None:
    files = holy_algorithm_files()
    for file in HOLY_ALGORITHM.files:
        assert hashlib.sha256(files[file.name]).hexdigest() == file.sha256


def test_the_real_tables_parse_with_their_documented_row_counts() -> None:
    tables = real_tables()
    counts = [len(t) for t in (tables.topics, tables.topic_verses, tables.verse_meanings)]
    assert [*counts, len(tables.devotionals)] == [29, 510, 100, 30]


def test_read_table_parses_quoted_fields_and_crlf() -> None:
    data = b'topic,position,reference\r\n"Peace, at last",1,John 14:27\r\n'
    assert read_table("t.csv", data, TopicVerseRow) == [
        TopicVerseRow(topic="Peace, at last", position=1, reference="John 14:27")
    ]


@pytest.mark.parametrize(
    ("data", "message"),
    [
        (b"topic,reference,position\n", "header"),
        (b"\xef\xbb\xbftopic,position,reference\n", "header"),  # a byte-order mark
        (b"", "header"),
        (b"topic,position,reference\nPeace,1\n", "2 fields"),
        (b"topic,position,reference\nPeace,1,John 14:27,extra\n", "4 fields"),
        (b"topic,position,reference\nPeace,first,John 14:27\n", "row 1"),
        (b"topic,position,reference\nPeace,0,John 14:27\n", "row 1"),
        (b"topic,position,reference\nPeace,1,\n", "row 1"),
        (b"topic,position,reference\n\xff\n", "UTF-8"),
    ],
)
def test_read_table_rejects_what_the_codebook_does_not_allow(data: bytes, message: str) -> None:
    with pytest.raises(DatasetError, match=message):
        read_table("t.csv", data, TopicVerseRow)


def test_read_table_rejects_a_page_url_off_the_site() -> None:
    data = b"topic,question,answer,verse_count,url\nPeace,q,a,1,https://example.com/peace\n"
    with pytest.raises(DatasetError, match="row 1"):
        read_table("topics.csv", data, TopicRow)


def topic(name: str, count: int) -> TopicRow:
    return TopicRow(topic=name, question="q", answer="a", verse_count=count, url=URL)


def topic_verse(name: str, position: int) -> TopicVerseRow:
    return TopicVerseRow(topic=name, position=position, reference="John 14:27")


def test_check_tables_accepts_the_real_tables() -> None:
    check_tables(real_tables())


@pytest.mark.parametrize(
    ("topics", "topic_verses", "message"),
    [
        ([topic("Peace", 1), topic("Peace", 1)], [topic_verse("Peace", 1)], "more than once"),
        ([topic("Peace", 1)], [topic_verse("Hope", 1)], "isn't in topics"),
        ([topic("Peace", 2)], [topic_verse("Peace", 1), topic_verse("Peace", 3)], "1..n"),
        ([topic("Peace", 2)], [topic_verse("Peace", 1), topic_verse("Peace", 1)], "1..n"),
        ([topic("Peace", 3)], [topic_verse("Peace", 1), topic_verse("Peace", 2)], "says 3"),
    ],
)
def test_check_tables_rejects_inconsistent_topics(
    topics: list[TopicRow], topic_verses: list[TopicVerseRow], message: str
) -> None:
    tables = replace(real_tables(), topics=topics, topic_verses=topic_verses)
    with pytest.raises(DatasetError, match=message):
        check_tables(tables)


def test_check_tables_rejects_a_gap_in_the_devotional_days() -> None:
    tables = real_tables()
    with pytest.raises(DatasetError, match="days"):
        check_tables(replace(tables, devotionals=tables.devotionals[1:]))


def test_find_citations_in_order_with_ranges_and_numbered_books() -> None:
    text = (
        "God forgives (1 John 1:9, Psalm 103:12). Jesus tied them together in "
        "Matthew 6:14-15; see also Isaiah 52:13–53:12 and Song of Solomon 8:6."
    )
    citations = find_citations(text)
    assert citations.found == [
        "1 John 1:9",
        "Psalm 103:12",
        "Matthew 6:14-15",
        "Isaiah 52:13–53:12",
        "Song of Solomon 8:6",
    ]
    assert citations.unrecognized == []


def test_find_citations_flags_a_chapter_and_verse_it_cannot_attribute() -> None:
    citations = find_citations("Paul says so (Phillipians 4:6) and Jn 3:16.")
    assert citations.found == []
    assert citations.unrecognized == ["4:6", "3:16"]


def test_find_citations_ignores_a_book_name_without_a_verse() -> None:
    assert find_citations("John wrote to the churches in Revelation.").found == []
