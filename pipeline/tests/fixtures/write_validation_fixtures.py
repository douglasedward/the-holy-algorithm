"""Rebuild the fixtures `lamp validate` is tested with, from pinned input and pipeline output.

- tests/fixtures/holy_algorithm/*.csv: the Holy Algorithm tables, copied byte for byte
  from the pinned cache (tests check they still match the pins).
- tests/fixtures/versification.json: each translation's verse counts per chapter and its
  omitted verses, from out/bible. No verse text.

Run `uv run lamp ingest` and `uv run lamp normalize` first, then
`uv run python tests/fixtures/write_validation_fixtures.py`, and review the diff.
"""

from pathlib import Path

from lamp.bible import read_bible
from lamp.ingest import read_pinned
from lamp.sources import HOLY_ALGORITHM, SOURCES
from lamp.verse_index import VerseIndex
from tests.validation_fixtures import HOLY_ALGORITHM_DIR, VERSIFICATION, Versification

PIPELINE = Path(__file__).resolve().parents[2]


def main() -> None:
    HOLY_ALGORITHM_DIR.mkdir(exist_ok=True)
    for file in HOLY_ALGORITHM.files:
        target = HOLY_ALGORITHM_DIR / file.name
        target.write_bytes(read_pinned(PIPELINE / ".cache", file))
        print(f"wrote {target.relative_to(PIPELINE)}")

    indexes = [
        VerseIndex.from_text(read_bible(PIPELINE / "out" / "bible" / f"{s.translation}.json"))
        for s in SOURCES
    ]
    VERSIFICATION.write_text(Versification(indexes=indexes).model_dump_json() + "\n", "utf-8")
    print(f"wrote {VERSIFICATION.relative_to(PIPELINE)}")


if __name__ == "__main__":
    main()
