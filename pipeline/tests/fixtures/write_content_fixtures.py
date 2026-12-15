"""Write fixtures/api/content-sample.json: approved content rows for the API's pack tests.

Real Holy Algorithm references, chosen without a model: each moment takes its first 12
candidates, and the verse of the day the first 365, in the order `lamp draft` offers them
(at most 3 verses each). Every row is `approved`, so the publish service can build a full
pack from them. This is test content: it is published only to the dev Blob store, never to
production, and it holds no verse text.

Run `uv run lamp ingest`, `uv run lamp normalize`, and `uv run lamp validate` first, then
`uv run python tests/fixtures/write_content_fixtures.py`, and review the diff.
`tests/test_content_fixtures.py` checks the committed file against the pinned CSVs.
"""

import calendar
import json
from pathlib import Path
from typing import Any

from lamp.draft.candidates import Candidate, moment_candidates, votd_candidates
from lamp.draft.config import MAX_VERSES
from lamp.holy_algorithm import HolyAlgorithmData
from lamp.moments import MOMENT_LIST_SIZE, MOMENTS
from lamp.refs import parse_osis

PIPELINE = Path(__file__).resolve().parents[2]
CONTENT_SAMPLE = PIPELINE.parent / "fixtures" / "api" / "content-sample.json"

STAMP = "2026-12-15T00:00:00+00:00"
VOTD_YEAR_DAYS = 365


def short(candidate: Candidate) -> bool:
    """At most MAX_VERSES verses, within one chapter (counted without the text)."""
    ref = parse_osis(candidate.osis)
    if ref.start.verse is None or ref.end.verse is None:
        return False
    return ref.start.chapter == ref.end.chapter and ref.end.verse - ref.start.verse < MAX_VERSES


def row(kind: str, group: str, item: str, position: int, c: Candidate) -> dict[str, Any]:
    return {
        "kind": kind,
        "group_key": group,
        "item_key": item,
        "position": position,
        "osis": c.osis,
        "source": c.source,
        "rationale": "Fixture: first candidate in order, no model.",
        "status": "approved",
        "model": "fixture",
        "prompt_version": "fixture",
        "run_id": "fixture",
        "created_at": STAMP,
        "reviewed_at": STAMP,
    }


def votd_dates() -> list[str]:
    return [
        f"{m:02d}-{d:02d}"
        for m in range(1, 13)
        for d in range(1, calendar.monthrange(2025, m)[1] + 1)
    ]


def content_sample(data: HolyAlgorithmData) -> dict[str, list[dict[str, Any]]]:
    drafts = []
    for moment in MOMENTS:
        picks = [c for c in moment_candidates(data, moment) if short(c)][:MOMENT_LIST_SIZE]
        assert len(picks) == MOMENT_LIST_SIZE, moment.id
        drafts += [
            row("moment_verse", moment.id, c.osis, i, c) for i, c in enumerate(picks, start=1)
        ]
    picks = [c for c in votd_candidates(data) if short(c)][:VOTD_YEAR_DAYS]
    assert len(picks) == VOTD_YEAR_DAYS
    for date, c in zip(votd_dates(), picks, strict=True):
        drafts.append(row("votd", date[:2], date, int(date[3:]), c))
    return {"drafts": drafts}


def main() -> None:
    data = HolyAlgorithmData.model_validate_json(
        (PIPELINE / "out" / "holy_algorithm.json").read_bytes()
    )
    sample = content_sample(data)
    CONTENT_SAMPLE.write_text(json.dumps(sample, indent=2) + "\n", "utf-8")
    print(f"wrote {CONTENT_SAMPLE.relative_to(PIPELINE.parent)} ({len(sample['drafts'])} drafts)")


if __name__ == "__main__":
    main()
