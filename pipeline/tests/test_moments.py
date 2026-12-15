"""lamp.moments against the cross-language fixture and the real Holy Algorithm topics."""

import json
from pathlib import Path

import pytest

from lamp.moments import MOMENT_IDS, MOMENTS, moment
from tests.validation_fixtures import real_tables

FIXTURE_PATH = Path(__file__).resolve().parents[2] / "fixtures" / "moments.json"


def test_moments_match_the_fixture_in_order() -> None:
    fixture = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    assert [{"id": m.id, "label": m.label} for m in MOMENTS] == fixture["moments"]


def test_every_mapped_topic_exists() -> None:
    names = {t.topic for t in real_tables().topics}
    for m in MOMENTS:
        assert m.topics, m.id
        assert set(m.topics) <= names, m.id
        assert len(set(m.topics)) == len(m.topics), m.id


def test_lookup() -> None:
    assert moment("big-decision").label == "Big decision"
    assert len(MOMENT_IDS) == 10
    with pytest.raises(KeyError):
        moment("sad")
