"""Golden test: Philippians 4 in all three translations produces exactly this text.

The golden files are pipeline output, reviewed and committed, never typed by hand.
Regenerate them with `uv run python tests/fixtures/write_golden.py` after a deliberate
change, and review the diff.
"""

from pathlib import Path

import pytest

from lamp.bible import Chapter
from lamp.normalize import normalize_chapter
from tests.helloao_fixtures import raw_chapter

GOLDEN = Path(__file__).resolve().parent / "fixtures" / "golden"

CASES = [("BSB", "BSB"), ("eng_kjv", "KJV"), ("ENGWEBP", "WEB")]


@pytest.mark.parametrize(("helloao_id", "translation"), CASES)
def test_philippians_4_matches_the_golden_text(helloao_id: str, translation: str) -> None:
    golden = Chapter.model_validate_json((GOLDEN / f"PHP.4.{translation}.json").read_bytes())
    assert normalize_chapter("PHP", raw_chapter(helloao_id, "PHP", 4)) == golden
