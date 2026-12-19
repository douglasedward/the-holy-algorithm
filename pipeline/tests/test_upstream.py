"""lamp check-upstream: what changed at helloao and Zenodo since the files were pinned."""

import hashlib
import json
from pathlib import Path
from urllib.error import URLError

import pytest

from lamp.sources import DataFile, Source
from lamp.upstream import UpstreamChange, check_upstream, issue_body

PINNED = b'{"books": []}'
CHANGED = b'{"books": ["new"]}'


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def make_source(helloao_id: str) -> Source:
    return Source(
        translation="BSB", helloao_id=helloao_id, name="Test Bible", sha256=sha256(PINNED)
    )


A = make_source("A")
B = make_source("B")


class FakeUpstream:
    def __init__(self, responses: dict[str, bytes | Exception]) -> None:
        self.responses = responses

    def __call__(self, url: str) -> bytes:
        response = self.responses[url]
        if isinstance(response, Exception):
            raise response
        return response


def saved_files(out_dir: Path) -> list[Path]:
    return [p for p in out_dir.rglob("*") if p.is_file()]


def test_nothing_changed(tmp_path: Path) -> None:
    result = check_upstream([A, B], tmp_path, FakeUpstream({A.url: PINNED, B.url: PINNED}))

    assert result.changes == ()
    assert result.failures == ()
    assert saved_files(tmp_path) == []


def test_reports_and_saves_a_changed_file(tmp_path: Path) -> None:
    result = check_upstream([A, B], tmp_path, FakeUpstream({A.url: CHANGED, B.url: PINNED}))

    saved = tmp_path / "helloao" / "A.complete.json"
    assert result.changes == (UpstreamChange(A.url, sha256(PINNED), sha256(CHANGED), saved),)
    assert result.failures == ()
    assert saved.read_bytes() == CHANGED


def test_a_failed_source_does_not_hide_a_change_in_another(tmp_path: Path) -> None:
    upstream = FakeUpstream({A.url: URLError("down"), B.url: CHANGED})

    result = check_upstream([A, B], tmp_path, upstream)

    assert [c.url for c in result.changes] == [B.url]
    (failure,) = result.failures
    assert A.url in failure
    assert "down" in failure


def test_an_html_page_is_a_failure_not_a_change(tmp_path: Path) -> None:
    result = check_upstream([A], tmp_path, FakeUpstream({A.url: b"<html>busy</html>"}))

    assert result.changes == ()
    (failure,) = result.failures
    assert A.url in failure
    assert "not JSON" in failure
    assert saved_files(tmp_path) == []


@pytest.mark.parametrize("body", [b"\n <!doctype html><title>Maintenance</title>", b"", b"\n"])
def test_an_error_page_for_a_csv_is_a_failure_not_a_change(tmp_path: Path, body: bytes) -> None:
    file = DataFile("123", "topics.csv", sha256(b"topic\n"))

    result = check_upstream([file], tmp_path, FakeUpstream({file.url: body}))

    assert result.changes == ()
    (failure,) = result.failures
    assert file.url in failure
    assert "not CSV" in failure
    assert saved_files(tmp_path) == []


def test_a_changed_csv_is_a_change(tmp_path: Path) -> None:
    file = DataFile("123", "topics.csv", sha256(b"topic\n"))

    result = check_upstream([file], tmp_path, FakeUpstream({file.url: b"topic\nPeace\n"}))

    assert [c.url for c in result.changes] == [file.url]
    assert result.failures == ()


@pytest.mark.parametrize("later", [PINNED, URLError("down")])
def test_a_later_run_keeps_the_file_under_review(tmp_path: Path, later: bytes | Exception) -> None:
    # helloao serves only its latest version, and its caches can serve the old one again.
    (change,) = check_upstream([A], tmp_path, FakeUpstream({A.url: CHANGED})).changes

    check_upstream([A], tmp_path, FakeUpstream({A.url: later}))

    assert change.saved.read_bytes() == CHANGED


def test_the_issue_body_lists_every_change() -> None:
    changes = [
        UpstreamChange(s.url, sha256(PINNED), sha256(json.dumps(i).encode()), Path("x"))
        for i, s in enumerate((A, B))
    ]

    body = issue_body(changes)

    for change in changes:
        assert change.url in body
        assert change.pinned_sha256 in body
        assert change.actual_sha256 in body
    assert "pipeline/sources/README.md" in body
