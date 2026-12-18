"""lamp ingest: the cache is filled from the committed sources, pinned by checksum."""

import gzip
import hashlib
from collections.abc import Callable
from pathlib import Path

import pytest

from lamp.ingest import (
    ChecksumError,
    Pinned,
    SourceError,
    cache_path,
    ingest,
    load_source,
    source_path,
)
from lamp.sources import HOLY_ALGORITHM, SOURCES, DataFile, Source

PAYLOAD = b'{"books": []}'
SOURCES_DIR = Path(__file__).resolve().parents[1] / "sources"


def make_source(payload: bytes = PAYLOAD) -> Source:
    return Source(
        translation="BSB",
        helloao_id="TEST",
        name="Test Bible",
        sha256=hashlib.sha256(payload).hexdigest(),
    )


def commit_source(sources_dir: Path, source: Pinned, payload: bytes) -> None:
    path = source_path(sources_dir, source)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(payload) if path.suffix == ".gz" else payload)


def test_fills_the_cache_from_the_committed_source(tmp_path: Path) -> None:
    source = make_source()
    commit_source(tmp_path / "sources", source, PAYLOAD)

    ingest([source], tmp_path / "cache", tmp_path / "sources")

    assert cache_path(tmp_path / "cache", source).read_bytes() == PAYLOAD


def test_replaces_a_corrupt_cached_file(tmp_path: Path) -> None:
    source = make_source()
    commit_source(tmp_path / "sources", source, PAYLOAD)
    cached = cache_path(tmp_path / "cache", source)
    cached.parent.mkdir(parents=True)
    cached.write_bytes(b"truncated")

    ingest([source], tmp_path / "cache", tmp_path / "sources")

    assert cached.read_bytes() == PAYLOAD


def test_keeps_a_cached_file_that_matches_without_a_committed_source(tmp_path: Path) -> None:
    source = make_source()
    cached = cache_path(tmp_path / "cache", source)
    cached.parent.mkdir(parents=True)
    cached.write_bytes(PAYLOAD)

    ingest([source], tmp_path / "cache", tmp_path / "no-sources")

    assert cached.read_bytes() == PAYLOAD


def test_names_a_missing_committed_source(tmp_path: Path) -> None:
    with pytest.raises(SourceError, match=r"TEST\.complete\.json\.gz"):
        ingest([make_source()], tmp_path / "cache", tmp_path / "sources")


def test_rejects_a_committed_source_that_does_not_match_its_pin(tmp_path: Path) -> None:
    source = make_source()
    commit_source(tmp_path / "sources", source, b"something else")

    with pytest.raises(ChecksumError, match=r"TEST\.complete\.json\.gz") as exc:
        ingest([source], tmp_path / "cache", tmp_path / "sources")

    assert source.sha256 in str(exc.value)
    assert not cache_path(tmp_path / "cache", source).exists()


@pytest.mark.parametrize("damage", [lambda b: b[:-10], lambda b: b"not gzip"])
def test_names_a_damaged_gzip_file(tmp_path: Path, damage: Callable[[bytes], bytes]) -> None:
    source = make_source()
    commit_source(tmp_path / "sources", source, PAYLOAD)
    path = source_path(tmp_path / "sources", source)
    path.write_bytes(damage(path.read_bytes()))

    with pytest.raises(SourceError, match=r"TEST\.complete\.json\.gz"):
        ingest([source], tmp_path / "cache", tmp_path / "sources")


def test_every_pin_has_its_committed_source(tmp_path: Path) -> None:
    ingest([*SOURCES, *HOLY_ALGORITHM.files], tmp_path, SOURCES_DIR)


def test_load_source_reads_a_cached_file_that_matches(tmp_path: Path) -> None:
    payload = b'{"translation": {"id": "TEST", "name": "Test"}, "books": []}'
    source = make_source(payload)
    commit_source(tmp_path / "sources", source, payload)
    ingest([source], tmp_path, tmp_path / "sources")

    assert load_source(tmp_path, source).translation.id == "TEST"


def test_load_source_without_a_cache_says_to_ingest_first(tmp_path: Path) -> None:
    with pytest.raises(SourceError, match="lamp ingest"):
        load_source(tmp_path, make_source())


def test_load_source_rejects_a_cache_that_no_longer_matches(tmp_path: Path) -> None:
    source = make_source()
    cache_path(tmp_path, source).parent.mkdir(parents=True)
    cache_path(tmp_path, source).write_bytes(b"edited by hand")
    with pytest.raises(SourceError, match="lamp ingest"):
        load_source(tmp_path, source)


def test_load_source_reports_a_pinned_file_that_fails_the_models(tmp_path: Path) -> None:
    payload = b'{"translation": {"id": "TEST", "name": "Test"}, "books": [{"id": 1}]}'
    source = make_source(payload)
    commit_source(tmp_path / "sources", source, payload)
    ingest([source], tmp_path, tmp_path / "sources")

    with pytest.raises(SourceError, match="source models"):
        load_source(tmp_path, source)


def test_a_zenodo_file_is_committed_uncompressed(tmp_path: Path) -> None:
    file = DataFile("123", "topics.csv", hashlib.sha256(PAYLOAD).hexdigest())

    assert source_path(tmp_path, file) == tmp_path / "zenodo" / "123" / "topics.csv"


def test_the_holy_algorithm_pins_cover_the_four_tables() -> None:
    names = [f.name for f in HOLY_ALGORITHM.files]
    assert names == ["topics.csv", "topic_verses.csv", "verse_meanings.csv", "devotionals.csv"]
    assert {f.record for f in HOLY_ALGORITHM.files} == {"25138091"}
