"""Which verses a translation has: the shape of the text, without the text.

Validation needs only this, so the test suite can carry the real versification as a small
fixture (tests/fixtures/versification.json) instead of the Bible text.
"""

from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, field_serializer

from lamp.bible import BibleText
from lamp.normalize import chapter_osis, verse_osis
from lamp.refs import Ref, parse_osis
from lamp.sources import Translation

VerseProblem = Literal["missing_verse", "omitted_verse"]


class VerseIndex(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    translation: Translation
    chapters: dict[str, int]
    """Chapter OSIS ID -> its last verse. Verses run 1..n with no gaps."""
    omitted: frozenset[str]
    """Verses the translation omits: keys with no text."""

    @field_serializer("omitted")
    def _sorted_omitted(self, omitted: frozenset[str]) -> list[str]:
        return sorted(omitted)  # a set's order changes between runs; the output must not

    @classmethod
    def from_text(cls, text: BibleText) -> Self:
        chapters: dict[str, int] = {}
        omitted: set[str] = set()
        for book in text.books:
            for chapter in book.chapters:
                number = parse_osis(chapter.osis).start.chapter
                count = len(chapter.verses)
                expected = [verse_osis(book.id, number, n) for n in range(1, count + 1)]
                if [v.osis for v in chapter.verses] != expected:
                    raise ValueError(f"{text.translation} {chapter.osis}: verses aren't 1..n")
                chapters[chapter.osis] = len(chapter.verses)
                omitted.update(v.osis for v in chapter.verses if v.omitted)
        return cls(translation=text.translation, chapters=chapters, omitted=frozenset(omitted))

    def problems(self, ref: Ref) -> list[tuple[VerseProblem, str]]:
        """Every verse of a verse-level reference this translation can't show.

        A verse past the end of its chapter is missing (reported once per chapter, at the
        first missing verse); a verse the translation omits is omitted.
        """
        if ref.start.verse is None or ref.end.verse is None:
            raise ValueError("problems() takes a verse or verse range, not a chapter")
        found: list[tuple[VerseProblem, str]] = []
        for number in range(ref.start.chapter, ref.end.chapter + 1):
            last = self.chapters.get(chapter_osis(ref.book, number), 0)
            first = ref.start.verse if number == ref.start.chapter else 1
            stop = ref.end.verse if number == ref.end.chapter else last
            # max(): a start verse past the end of its chapter is still checked, and missing.
            for verse in range(first, max(stop, first) + 1):
                osis = verse_osis(ref.book, number, verse)
                if verse > last:
                    found.append(("missing_verse", osis))
                    break
                if osis in self.omitted:
                    found.append(("omitted_verse", osis))
        return found
