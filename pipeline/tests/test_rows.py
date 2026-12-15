import pytest

from lamp.bible import Book, Chapter, Verse
from lamp.rows import TABLES, RowsError, bible_rows, book_rows, values
from tests.bible_fixtures import sample_texts


def test_books_are_the_66_book_canon_in_order() -> None:
    books = book_rows()
    assert len(books) == 66
    assert [b.position for b in books] == list(range(1, 67))
    assert (books[0].id, books[0].testament, books[0].chapters) == ("GEN", "OT", 50)
    assert (books[38].id, books[38].testament) == ("MAL", "OT")
    assert (books[39].id, books[39].testament) == ("MAT", "NT")
    assert (books[65].id, books[65].testament) == ("REV", "NT")


def test_every_translation_gets_the_same_verse_keys() -> None:
    rows = bible_rows(sample_texts())
    by_translation: dict[str, list[str]] = {}
    for verse in rows.verses:
        by_translation.setdefault(verse.translation_id, []).append(verse.osis)
    assert set(by_translation) == {"BSB", "KJV", "WEB"}
    assert by_translation["BSB"] == by_translation["KJV"] == by_translation["WEB"]
    assert [t.id for t in rows.translations] == ["BSB", "KJV", "WEB"]


def test_an_omitted_verse_is_a_row_with_no_text() -> None:
    rows = bible_rows(sample_texts())
    acts_8_37 = {v.translation_id: v for v in rows.verses if v.osis == "ACT.8.37"}
    assert acts_8_37["BSB"].omitted and acts_8_37["BSB"].text is None
    assert acts_8_37["WEB"].omitted and acts_8_37["WEB"].text is None
    assert not acts_8_37["KJV"].omitted and acts_8_37["KJV"].text


def test_a_superscription_stays_on_its_chapter() -> None:
    rows = bible_rows(sample_texts())
    psalm_3 = [c for c in rows.chapters if c.osis == "PSA.3"]
    assert len(psalm_3) == 3
    assert all(c.superscription for c in psalm_3)
    text = {t.translation: t for t in sample_texts()}["BSB"]
    psa = next(b for b in text.books if b.id == "PSA")
    verse_1 = next(v for v in rows.verses if v.osis == "PSA.3.1" and v.translation_id == "BSB")
    assert verse_1.text == psa.chapters[0].verses[0].text


def test_chapter_rows_count_their_verses() -> None:
    rows = bible_rows(sample_texts())
    for chapter in rows.chapters:
        count = sum(
            1
            for v in rows.verses
            if v.translation_id == chapter.translation_id
            and (v.book_id, v.chapter) == (chapter.book_id, chapter.chapter)
        )
        assert chapter.verse_count == count


def test_values_follow_the_column_order() -> None:
    rows = bible_rows(sample_texts())
    verses = next(t for t in TABLES if t.name == "verses")
    first = rows.verses[0]
    assert values(verses, first) == (
        first.translation_id,
        first.book_id,
        first.chapter,
        first.verse,
        first.osis,
        first.text,
        first.omitted,
    )


def test_translations_with_different_keys_are_rejected() -> None:
    bsb, kjv, _ = sample_texts()
    # Drop KJV's last book: the keys no longer match.
    short = kjv.model_copy(update={"books": kjv.books[:-1]})
    with pytest.raises(RowsError, match="lamp normalize"):
        bible_rows([bsb, short])


def test_a_translation_may_appear_only_once() -> None:
    bsb = sample_texts()[0]
    with pytest.raises(RowsError, match="only once"):
        bible_rows([bsb, bsb])


def test_a_verse_filed_under_the_wrong_chapter_is_rejected() -> None:
    bsb = sample_texts()[0]
    stray = Verse(osis="PSA.4.1", omitted=True)
    psa = bsb.books[0]
    chapter = psa.chapters[0]
    broken = Chapter(osis=chapter.osis, verses=[*chapter.verses, stray])
    text = bsb.model_copy(
        update={"books": [Book(id=psa.id, name=psa.name, chapters=[broken]), *bsb.books[1:]]}
    )
    with pytest.raises(RowsError, match=r"isn.t in PSA\.3"):
        bible_rows([text])
