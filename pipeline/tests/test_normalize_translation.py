"""normalize_translation, apply_remaps and align: whole translations in KJV versification.

Synthetic translations use placeholder words; the remap test uses WEB's real Romans.
"""

import pytest

from lamp.bible import BibleText, Book, Chapter, SourceInfo, Verse
from lamp.helloao import Complete
from lamp.normalize import (
    NormalizeError,
    align,
    apply_remaps,
    normalize_chapter,
    normalize_translation,
)
from lamp.refs import BOOKS
from lamp.sources import SOURCES, Translation
from tests.helloao_fixtures import fixture, raw_chapter

BSB = SOURCES[0]
WEB = SOURCES[2]


def synthetic_complete(books: list[tuple[str, int]] | None = None) -> Complete:
    """Every canonical book, each chapter one placeholder verse."""
    books = books if books is not None else [(b.id, b.chapters) for b in BOOKS]
    return Complete.model_validate(
        {
            "translation": {"id": "TEST", "name": "Test"},
            "books": [
                {
                    "id": book_id,
                    "numberOfChapters": count,
                    "chapters": [
                        {
                            "chapter": {
                                "number": n,
                                "content": [{"type": "verse", "number": 1, "content": ["alpha"]}],
                            }
                        }
                        for n in range(1, count + 1)
                    ],
                }
                for book_id, count in books
            ],
        }
    )


# --- The canon ------------------------------------------------------------------------


def test_a_complete_canon_normalizes() -> None:
    text = normalize_translation(BSB, synthetic_complete())
    assert text.translation == "BSB"
    assert text.name == "Berean Standard Bible"
    assert text.source == SourceInfo(provider="helloao", id="BSB", url=BSB.url, sha256=BSB.sha256)
    assert [b.id for b in text.books] == [b.id for b in BOOKS]
    assert text.books[18].name == "Psalm"
    assert sum(len(b.chapters) for b in text.books) == 1189


def test_missing_books_fail() -> None:
    with pytest.raises(NormalizeError, match="books"):
        normalize_translation(BSB, fixture("BSB"))


def test_extra_books_fail() -> None:
    books = [(b.id, b.chapters) for b in BOOKS] + [("TOB", 14)]
    with pytest.raises(NormalizeError, match="books"):
        normalize_translation(BSB, synthetic_complete(books))


def test_a_wrong_chapter_count_fails() -> None:
    books = [(b.id, b.chapters) for b in BOOKS]
    books[0] = ("GEN", 49)
    with pytest.raises(NormalizeError, match="GEN"):
        normalize_translation(BSB, synthetic_complete(books))


# --- Versification remaps -------------------------------------------------------------


def web_romans() -> list[Chapter]:
    return [normalize_chapter("ROM", raw_chapter("ENGWEBP", "ROM", n)) for n in (14, 16)]


def test_web_doxology_moves_to_romans_16() -> None:
    before = {v.osis: v for c in web_romans() for v in c.verses}
    after = {v.osis: v for c in apply_remaps(web_romans(), WEB.remaps) for v in c.verses}

    for source, target in WEB.remaps:
        assert after[target].text == before[source].text
        assert source not in after
    assert before["ROM.16.25"].omitted
    assert max(int(osis.rsplit(".", 1)[1]) for osis in after if osis.startswith("ROM.14.")) == 23


def test_a_remap_onto_a_verse_with_text_fails() -> None:
    chapters = [
        Chapter(osis="ROM.14", verses=[Verse(osis="ROM.14.24", text="alpha")]),
        Chapter(osis="ROM.16", verses=[Verse(osis="ROM.16.25", text="beta")]),
    ]
    with pytest.raises(NormalizeError, match=r"ROM\.16\.25"):
        apply_remaps(chapters, (("ROM.14.24", "ROM.16.25"),))


def test_a_remap_from_a_missing_verse_fails() -> None:
    chapters = [Chapter(osis="ROM.14", verses=[]), Chapter(osis="ROM.16", verses=[])]
    with pytest.raises(NormalizeError, match=r"ROM\.14\.24"):
        apply_remaps(chapters, (("ROM.14.24", "ROM.16.25"),))


# --- Alignment across translations ----------------------------------------------------


def bible(
    translation: Translation, verses: dict[str, str | None], sup: str | None = None
) -> BibleText:
    def make(osis: str, text: str | None) -> Verse:
        return Verse(osis=osis, text=text) if text else Verse(osis=osis, omitted=True)

    chapter = Chapter(
        osis="PSA.3", superscription=sup, verses=[make(o, t) for o, t in verses.items()]
    )
    return BibleText(
        translation=translation,
        name=translation,
        source=SourceInfo(provider="helloao", id=translation, url="u", sha256="s"),
        remaps=[],
        books=[Book(id="PSA", name="Psalm", chapters=[chapter])],
    )


def omissions(bsb: set[str] | None = None) -> dict[Translation, frozenset[str]]:
    return {"BSB": frozenset(bsb or set()), "KJV": frozenset()}


def verses_of(text: BibleText) -> list[Verse]:
    return text.books[0].chapters[0].verses


def test_a_verse_missing_from_one_translation_is_added_as_omitted() -> None:
    kjv = bible("KJV", {"PSA.3.1": "a", "PSA.3.2": "b", "PSA.3.3": "c"})
    bsb = bible("BSB", {"PSA.3.1": "a", "PSA.3.3": "c"})

    aligned = align([bsb, kjv], omissions(bsb={"PSA.3.2"}))

    assert verses_of(aligned[0]) == [
        Verse(osis="PSA.3.1", text="a"),
        Verse(osis="PSA.3.2", omitted=True),
        Verse(osis="PSA.3.3", text="c"),
    ]
    assert verses_of(aligned[1]) == verses_of(kjv)


def test_an_unexpected_omission_fails() -> None:
    kjv = bible("KJV", {"PSA.3.1": "a", "PSA.3.2": "b"})
    bsb = bible("BSB", {"PSA.3.1": "a", "PSA.3.2": None})
    with pytest.raises(NormalizeError, match=r"BSB.*PSA\.3\.2"):
        align([bsb, kjv], omissions())


def test_an_expected_omission_that_has_text_fails() -> None:
    kjv = bible("KJV", {"PSA.3.1": "a"})
    bsb = bible("BSB", {"PSA.3.1": "a"})
    with pytest.raises(NormalizeError, match=r"BSB.*PSA\.3\.1"):
        align([bsb, kjv], omissions(bsb={"PSA.3.1"}))


def test_superscriptions_must_agree_on_which_psalms_have_one() -> None:
    kjv = bible("KJV", {"PSA.3.1": "a"}, sup="title")
    bsb = bible("BSB", {"PSA.3.1": "a"}, sup=None)
    with pytest.raises(NormalizeError, match="superscription"):
        align([bsb, kjv], omissions())
