"""lamp ingest: downloads are pinned by checksum and cached under pipeline/.cache/."""

import hashlib
from pathlib import Path

import pytest

from lamp.ingest import ChecksumError, SourceError, cache_path, ingest, load_source
from lamp.sources import HOLY_ALGORITHM, DataFile, Source

PAYLOAD = b'{"books": []}'


def make_source(payload: bytes = PAYLOAD) -> Source:
    return Source(
        translation="BSB",
        helloao_id="TEST",
        name="Test Bible",
        sha256=hashlib.sha256(payload).hexdigest(),
    )


class FakeFetch:
    def __init__(self, payload: bytes) -> None:
        self.payload = payload
        self.urls: list[str] = []

    def __call__(self, url: str) -> bytes:
        self.urls.append(url)
        return self.payload


def test_downloads_a_missing_file_into_the_cache(tmp_path: Path) -> None:
    source = make_source()
    fetch = FakeFetch(PAYLOAD)

    ingest([source], tmp_path, fetch)

    assert fetch.urls == ["https://bible.helloao.org/api/TEST/complete.json"]
    assert cache_path(tmp_path, source).read_bytes() == PAYLOAD


def test_skips_the_download_when_the_cached_file_matches(tmp_path: Path) -> None:
    source = make_source()
    cache_path(tmp_path, source).parent.mkdir(parents=True)
    cache_path(tmp_path, source).write_bytes(PAYLOAD)
    fetch = FakeFetch(PAYLOAD)

    ingest([source], tmp_path, fetch)

    assert fetch.urls == []


def test_downloads_again_when_the_cached_file_is_corrupt(tmp_path: Path) -> None:
    source = make_source()
    cache_path(tmp_path, source).parent.mkdir(parents=True)
    cache_path(tmp_path, source).write_bytes(b"truncated")
    fetch = FakeFetch(PAYLOAD)

    ingest([source], tmp_path, fetch)

    assert len(fetch.urls) == 1
    assert cache_path(tmp_path, source).read_bytes() == PAYLOAD


def test_rejects_a_download_whose_checksum_changed(tmp_path: Path) -> None:
    source = make_source()
    fetch = FakeFetch(b'{"books": ["upstream changed"]}')

    with pytest.raises(ChecksumError) as exc:
        ingest([source], tmp_path, fetch)

    assert source.sha256 in str(exc.value)
    assert not cache_path(tmp_path, source).exists()


def test_load_source_reads_a_cached_file_that_matches(tmp_path: Path) -> None:
    payload = b'{"translation": {"id": "TEST", "name": "Test"}, "books": []}'
    source = make_source(payload)
    ingest([source], tmp_path, FakeFetch(payload))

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
    ingest([source], tmp_path, FakeFetch(payload))

    with pytest.raises(SourceError, match="source models"):
        load_source(tmp_path, source)


def test_a_zenodo_file_is_fetched_from_its_record_and_cached_under_it(tmp_path: Path) -> None:
    file = DataFile("123", "topics.csv", hashlib.sha256(PAYLOAD).hexdigest())
    fetch = FakeFetch(PAYLOAD)

    ingest([file], tmp_path, fetch)

    assert fetch.urls == ["https://zenodo.org/api/records/123/files/topics.csv/content"]
    assert cache_path(tmp_path, file) == tmp_path / "zenodo" / "123" / "topics.csv"
    assert cache_path(tmp_path, file).read_bytes() == PAYLOAD


def test_the_holy_algorithm_pins_cover_the_four_tables() -> None:
    names = [f.name for f in HOLY_ALGORITHM.files]
    assert names == ["topics.csv", "topic_verses.csv", "verse_meanings.csv", "devotionals.csv"]
    assert {f.record for f in HOLY_ALGORITHM.files} == {"25138091"}
