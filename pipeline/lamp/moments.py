"""The 10 moments, and the Holy Algorithm topics each one draws its candidates from.

The moments are product definitions; the TypeScript twin is packages/shared/src/moments.ts,
and both are tested against fixtures/moments.json. The topic map is the pipeline's alone
(see "Moments Content and Packs" in context/architecture.md, decided 2026-12-15).
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Moment:
    id: str
    label: str
    topics: tuple[str, ...]
    """Holy Algorithm topic names, main topic first."""


MOMENTS: tuple[Moment, ...] = (
    Moment("anxious", "Anxious", ("Anxiety", "Peace", "Trusting God")),
    Moment("grateful", "Grateful", ("Thankfulness", "Joy")),
    Moment("lonely", "Lonely", ("Loneliness", "Friendship", "Comfort")),
    Moment("tired", "Tired", ("Strength", "Encouragement", "Comfort")),
    Moment("grieving", "Grieving", ("Grief", "Comfort")),
    Moment("afraid", "Afraid", ("Fear", "Courage")),
    Moment("angry", "Angry", ("Anger", "Patience", "Forgiveness")),
    Moment("hopeful", "Hopeful", ("Hope", "Encouragement")),
    Moment("big-decision", "Big decision", ("Wisdom", "Trusting God")),
    Moment("joyful", "Joyful", ("Joy", "Thankfulness")),
)

MOMENT_IDS: tuple[str, ...] = tuple(m.id for m in MOMENTS)

# The number of verses in every moment's list.
MOMENT_LIST_SIZE = 12


def moment(moment_id: str) -> Moment:
    for m in MOMENTS:
        if m.id == moment_id:
            return m
    raise KeyError(moment_id)
