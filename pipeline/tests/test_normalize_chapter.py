"""normalize_chapter: superscriptions, omitted verses and OSIS IDs, on raw helloao chapters.

Expected text is derived from the raw fixture pieces, never typed by hand.
"""

from typing import Any

import pytest

from lamp.bible import Chapter, Verse
from lamp.helloao import RawChapter, SubtitleBlock, TextItem
from lamp.normalize import NormalizeError, normalize_chapter, verse_text
from tests.helloao_fixtures import HELLOAO_IDS, raw_chapter, raw_verse


def chapter(helloao_id: str, book_id: str, number: int) -> Chapter:
    return normalize_chapter(book_id, raw_chapter(helloao_id, book_id, number))


def verse(ch: Chapter, number: int) -> Verse:
    return next(v for v in ch.verses if v.osis.endswith(f".{number}"))


def subtitle_text(helloao_id: str, book_id: str, number: int) -> str:
    (block,) = [
        b for b in raw_chapter(helloao_id, book_id, number).content if isinstance(b, SubtitleBlock)
    ]
    return " ".join(p for p in block.content if isinstance(p, str))


def descriptive_texts(helloao_id: str, book_id: str, chapter_no: int, verse_no: int) -> list[str]:
    block = raw_verse(helloao_id, book_id, chapter_no, verse_no)
    return [i.text for i in block.content if isinstance(i, TextItem) and i.descriptive]


def synthetic(number: int, *blocks: dict[str, Any]) -> RawChapter:
    return RawChapter.model_validate({"number": number, "content": list(blocks)})


# --- OSIS IDs -------------------------------------------------------------------------


def test_chapters_and_verses_carry_osis_ids() -> None:
    ch = chapter("BSB", "PHP", 4)
    assert ch.osis == "PHP.4"
    assert [v.osis for v in ch.verses[:3]] == ["PHP.4.1", "PHP.4.2", "PHP.4.3"]
    assert len(ch.verses) == 23


# --- Superscriptions ------------------------------------------------------------------


@pytest.mark.parametrize("helloao_id", ["eng_kjv", "ENGWEBP"])
@pytest.mark.parametrize("psalm", [3, 23])
def test_a_subtitle_block_becomes_the_superscription(helloao_id: str, psalm: int) -> None:
    ch = chapter(helloao_id, "PSA", psalm)
    expected = subtitle_text(helloao_id, "PSA", psalm)
    assert ch.superscription == expected
    text = verse(ch, 1).text
    assert text is not None
    assert expected not in text


@pytest.mark.parametrize("psalm", [3, 23, 51])
def test_bsb_superscription_is_taken_out_of_verse_1(psalm: int) -> None:
    ch = chapter("BSB", "PSA", psalm)
    (expected,) = descriptive_texts("BSB", "PSA", psalm, 1)
    assert ch.superscription == expected
    raw = raw_verse("BSB", "PSA", psalm, 1)
    assert verse(ch, 1).text == verse_text(raw, drop_descriptive=True)
    assert expected not in (verse(ch, 1).text or "")


def test_a_psalter_book_heading_is_not_a_superscription() -> None:
    assert subtitle_text("BSB", "PSA", 1).startswith("Psalms 1")
    assert chapter("BSB", "PSA", 1).superscription is None


@pytest.mark.parametrize("helloao_id", HELLOAO_IDS)
def test_psalm_119_acrostic_letters_are_dropped(helloao_id: str) -> None:
    ch = chapter(helloao_id, "PSA", 119)
    assert ch.superscription is None
    for v in ch.verses:
        raw = raw_verse(helloao_id, "PSA", 119, int(v.osis.rsplit(".", 1)[1]))
        assert v.text == verse_text(raw, drop_descriptive=True)
    if helloao_id == "ENGWEBP":
        (letter,) = descriptive_texts(helloao_id, "PSA", 119, 8)
        assert not (verse(ch, 8).text or "").endswith(letter)


def test_descriptive_text_outside_the_psalms_stays_in_the_verse() -> None:
    (lead,) = descriptive_texts("BSB", "ZEC", 12, 1)
    ch = chapter("BSB", "ZEC", 12)
    assert ch.superscription is None
    assert (verse(ch, 1).text or "").startswith(lead)


def test_chapters_outside_the_psalms_have_no_superscription() -> None:
    assert chapter("eng_kjv", "PHP", 4).superscription is None


def test_a_subtitle_outside_the_psalms_fails() -> None:
    raw = synthetic(
        1,
        {"type": "hebrew_subtitle", "content": ["alpha"]},
        {"type": "verse", "number": 1, "content": ["beta"]},
    )
    with pytest.raises(NormalizeError):
        normalize_chapter("PHP", raw)


def test_a_descriptive_item_later_in_a_psalm_fails() -> None:
    raw = synthetic(
        3,
        {"type": "verse", "number": 1, "content": ["alpha"]},
        {"type": "verse", "number": 2, "content": [{"text": "beta", "descriptive": True}]},
    )
    with pytest.raises(NormalizeError):
        normalize_chapter("PSA", raw)


def test_two_superscriptions_fail() -> None:
    raw = synthetic(
        3,
        {"type": "hebrew_subtitle", "content": ["alpha"]},
        {"type": "verse", "number": 1, "content": [{"text": "beta", "descriptive": True}, "g"]},
    )
    with pytest.raises(NormalizeError):
        normalize_chapter("PSA", raw)


# --- LORD / Lord ----------------------------------------------------------------------


def test_kjv_keeps_the_lord_distinction() -> None:
    assert "LORD" in (verse(chapter("eng_kjv", "PSA", 23), 1).text or "")
    philippians = verse(chapter("eng_kjv", "PHP", 4), 4).text or ""
    assert "Lord" in philippians
    assert "LORD" not in philippians


# --- Omitted verses -------------------------------------------------------------------


def test_an_empty_verse_is_marked_omitted() -> None:
    assert verse(chapter("ENGWEBP", "ACT", 8), 37) == Verse(osis="ACT.8.37", omitted=True)


def test_a_missing_verse_is_left_for_alignment() -> None:
    ch = chapter("BSB", "ACT", 8)
    assert "ACT.8.37" not in [v.osis for v in ch.verses]
    assert [v.osis for v in ch.verses][35:37] == ["ACT.8.36", "ACT.8.38"]


def test_an_omitted_verse_never_has_text() -> None:
    with pytest.raises(ValueError):
        Verse(osis="ACT.8.37", text="", omitted=False)
    with pytest.raises(ValueError):
        Verse(osis="ACT.8.37", text="alpha", omitted=True)


def test_a_repeated_verse_number_fails() -> None:
    raw = synthetic(
        1,
        {"type": "verse", "number": 1, "content": ["alpha"]},
        {"type": "verse", "number": 1, "content": ["beta"]},
    )
    with pytest.raises(NormalizeError):
        normalize_chapter("PHP", raw)


def test_verse_zero_fails() -> None:
    raw = synthetic(1, {"type": "verse", "number": 0, "content": ["alpha"]})
    with pytest.raises(NormalizeError):
        normalize_chapter("PHP", raw)
