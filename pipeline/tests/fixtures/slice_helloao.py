"""Rebuild tests/fixtures/helloao/*.json: raw helloao chapters cut from the pinned cache.

The fixtures are upstream input: whole chapters re-serialized from the cached JSON with
every value unchanged, never typed by hand.
Run `uv run lamp ingest` first, then `uv run python tests/fixtures/slice_helloao.py`.
"""

import json
from pathlib import Path
from typing import Any

from lamp.ingest import cache_path
from lamp.sources import SOURCES

PIPELINE = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "helloao"

# Each chapter exercises one normalization rule; see tests/test_normalize.py.
CHAPTERS: tuple[tuple[str, int], ...] = (
    ("GEN", 1),  # KJV pilcrows
    ("GEN", 14),  # a piece that is only an em dash
    ("EXO", 25),  # BSB: a piece that is only the [’’] artifact
    ("2SA", 11),  # a footnote splits a word from its question mark
    ("PSA", 1),  # BSB: a Psalter book heading, not a superscription
    ("PSA", 3),  # superscription
    ("PSA", 23),  # superscription; the LORD
    ("PSA", 51),  # BSB: a long superscription inside verse 1
    ("PSA", 119),  # acrostic letters, not a superscription
    ("ZEC", 12),  # BSB: descriptive text outside the Psalms is verse text
    ("MAT", 6),  # BSB: [’’] in 6:34
    ("ACT", 8),  # 8:37 omitted (BSB missing, WEB empty)
    ("ROM", 14),  # WEB: the doxology at 14:24-26
    ("ROM", 16),  # WEB: 16:25 empty, 16:26-27 missing
    ("PHP", 4),  # golden chapter
)


def slice_translation(complete: dict[str, Any]) -> dict[str, Any]:
    wanted: dict[str, set[int]] = {}
    for book_id, number in CHAPTERS:
        wanted.setdefault(book_id, set()).add(number)
    books = []
    for book in complete["books"]:
        if book["id"] not in wanted:
            continue
        chapters = [c for c in book["chapters"] if c["chapter"]["number"] in wanted[book["id"]]]
        books.append({**book, "chapters": chapters})
    return {"translation": complete["translation"], "books": books}


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for source in SOURCES:
        complete = json.loads(cache_path(PIPELINE / ".cache", source).read_text("utf-8"))
        sliced = slice_translation(complete)
        target = OUT / f"{source.helloao_id}.json"
        target.write_text(json.dumps(sliced, ensure_ascii=False) + "\n", "utf-8")
        print(f"wrote {target.relative_to(PIPELINE)}")


if __name__ == "__main__":
    main()
