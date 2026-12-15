"""VerseIndex: which verses a translation can show, checked per reference."""

import pytest

from lamp.bible import BibleText, Book, Chapter, SourceInfo, Verse
from lamp.refs import parse_reference
from lamp.sources import SOURCES
from lamp.verse_index import VerseIndex
from tests.validation_fixtures import real_indexes


def text_with(*chapters: Chapter) -> BibleText:
    """A synthetic translation; placeholder words stand in for verse text."""
    return BibleText(
        translation="BSB",
        name="Test",
        source=SourceInfo(provider="helloao", id="TEST", url="u", sha256="s"),
        remaps=[],
        errata=[],
        books=[Book(id="ACT", name="Acts", chapters=list(chapters))],
    )


def chapter(number: int, count: int, omitted: tuple[int, ...] = ()) -> Chapter:
    verses = [
        Verse(osis=f"ACT.{number}.{v}", omitted=True)
        if v in omitted
        else Verse(osis=f"ACT.{number}.{v}", text="word")
        for v in range(1, count + 1)
    ]
    return Chapter(osis=f"ACT.{number}", verses=verses)


INDEX = VerseIndex.from_text(text_with(chapter(7, 60), chapter(8, 40, omitted=(37,))))


def test_from_text_records_counts_and_omitted_verses() -> None:
    assert INDEX.chapters == {"ACT.7": 60, "ACT.8": 40}
    assert INDEX.omitted == {"ACT.8.37"}


def test_from_text_rejects_a_gap_in_the_verse_numbers() -> None:
    gap = Chapter(
        osis="ACT.1", verses=[Verse(osis="ACT.1.1", text="w"), Verse(osis="ACT.1.3", text="w")]
    )
    with pytest.raises(ValueError, match=r"1\.\.n"):
        VerseIndex.from_text(text_with(gap))


@pytest.mark.parametrize("reference", ["Acts 8:36", "Acts 8:38-40", "Acts 7:59-8:1"])
def test_verses_with_text_have_no_problems(reference: str) -> None:
    assert INDEX.problems(parse_reference(reference)) == []


def test_an_omitted_verse_is_reported() -> None:
    assert INDEX.problems(parse_reference("Acts 8:37")) == [("omitted_verse", "ACT.8.37")]


def test_an_omitted_verse_inside_a_range_is_reported() -> None:
    assert INDEX.problems(parse_reference("Acts 8:36-38")) == [("omitted_verse", "ACT.8.37")]


def test_a_verse_past_the_end_of_the_chapter_is_missing_once() -> None:
    assert INDEX.problems(parse_reference("Acts 8:39-45")) == [("missing_verse", "ACT.8.41")]


def test_a_cross_chapter_range_checks_both_chapters() -> None:
    problems = INDEX.problems(parse_reference("Acts 7:61-8:37"))
    assert problems == [("missing_verse", "ACT.7.61"), ("omitted_verse", "ACT.8.37")]


def test_a_chapter_reference_is_refused() -> None:
    with pytest.raises(ValueError, match="not a chapter"):
        INDEX.problems(parse_reference("Acts 8"))


def test_the_real_versification_fixture_matches_the_pins() -> None:
    # The committed fixture is pipeline output: KJV versification, the pinned omissions.
    indexes = real_indexes()
    for source in SOURCES:
        index = indexes[source.translation]
        assert len(index.chapters) == 1189
        assert sum(index.chapters.values()) == 31102
        assert index.omitted == source.omitted
