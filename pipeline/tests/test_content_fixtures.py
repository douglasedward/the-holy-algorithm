"""fixtures/api/content-sample.json is still what its script makes from the pinned data."""

import json

from lamp.sources import HOLY_ALGORITHM
from lamp.validate import validate
from tests.fixtures.write_content_fixtures import CONTENT_SAMPLE, content_sample
from tests.validation_fixtures import real_indexes, real_tables


def test_the_committed_content_sample_is_current() -> None:
    report, data = validate(HOLY_ALGORITHM, real_tables(), real_indexes())
    assert report.ok and data is not None
    committed = json.loads(CONTENT_SAMPLE.read_text("utf-8"))
    assert committed == content_sample(data)


def test_it_is_a_full_approved_set_of_references_only() -> None:
    drafts = json.loads(CONTENT_SAMPLE.read_text("utf-8"))["drafts"]
    assert sum(d["kind"] == "moment_verse" for d in drafts) == 120
    assert sum(d["kind"] == "votd" for d in drafts) == 365
    assert {d["status"] for d in drafts} == {"approved"}
    assert all("text" not in d for d in drafts)
