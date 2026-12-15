"""The references the model may choose from, built from the Holy Algorithm data.

Holy Algorithm supplies references only: its topic lists and devotional references pick
the candidates, and its prose never ships (decided 2026-12-15).
"""

from dataclasses import dataclass

from lamp.draft.errors import DraftError
from lamp.holy_algorithm import HolyAlgorithmData, VerseRef
from lamp.moments import Moment

DEVOTIONAL = "devotional"
VERSE_MEANING = "verse_meaning"


@dataclass(frozen=True)
class Candidate:
    osis: str
    reference: str
    """The display form, as Holy Algorithm published it."""
    source: str
    """The Holy Algorithm topic, `devotional` or `verse_meaning`: where it came from."""


def _add(found: dict[str, Candidate], ref: VerseRef, source: str) -> None:
    # The first source wins, so the moment's main topic labels a shared verse.
    found.setdefault(ref.osis, Candidate(ref.osis, ref.reference, source))


def moment_candidates(data: HolyAlgorithmData, moment: Moment) -> list[Candidate]:
    """The verses of the moment's topics, main topic first, each once."""
    topics = {t.topic: t for t in data.topics}
    found: dict[str, Candidate] = {}
    for name in moment.topics:
        if name not in topics:
            raise DraftError(f"{moment.id}: missing topic {name}")
        for verse in topics[name].verses:
            _add(found, verse.ref, name)
    return list(found.values())


def votd_candidates(data: HolyAlgorithmData) -> list[Candidate]:
    """Every Holy Algorithm reference, each once: devotionals, topic verses, meanings."""
    found: dict[str, Candidate] = {}
    for devotional in data.devotionals:
        _add(found, devotional.ref, DEVOTIONAL)
    for topic in data.topics:
        for verse in topic.verses:
            _add(found, verse.ref, topic.topic)
    for meaning in data.verse_meanings:
        _add(found, meaning.ref, VERSE_MEANING)
    return list(found.values())


def devotionals_for_month(data: HolyAlgorithmData, month: int) -> list[str]:
    """The devotional references the month must place: day d goes to month (d - 1) % 12 + 1,
    so the 30 spread over the year, two or three a month."""
    return [d.ref.osis for d in data.devotionals if (d.day - 1) % 12 + 1 == month]
