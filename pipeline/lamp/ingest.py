"""`lamp ingest`: download each pinned source into the cache, checking its checksum.

The only code that talks to the upstream sources (helloao, Zenodo). Everything later reads
the cache.
"""

import hashlib
import urllib.request
from collections.abc import Callable, Iterable
from pathlib import Path
from typing import Protocol

from pydantic import ValidationError

from lamp.helloao import Complete, parse_complete
from lamp.sources import Source

Fetch = Callable[[str], bytes]


class Pinned(Protocol):
    """A file fetched from `url` and cached at `cache_name`, pinned by its SHA-256."""

    @property
    def url(self) -> str: ...

    @property
    def sha256(self) -> str: ...

    @property
    def cache_name(self) -> str: ...


TIMEOUT_SECONDS = 60


class SourceError(Exception):
    """A source that isn't available as pinned."""


class ChecksumError(SourceError):
    """A download whose bytes don't match the pinned SHA-256."""


def cache_path(cache_dir: Path, source: Pinned) -> Path:
    return cache_dir / source.cache_name


def http_get(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "lamp-pipeline"})
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        body: bytes = response.read()
        return body


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def ingest(sources: Iterable[Pinned], cache_dir: Path, fetch: Fetch = http_get) -> None:
    """Make sure every source is cached with its pinned checksum; download what isn't."""
    for source in sources:
        path = cache_path(cache_dir, source)
        if path.exists() and _sha256(path.read_bytes()) == source.sha256:
            continue
        data = fetch(source.url)
        actual = _sha256(data)
        if actual != source.sha256:
            raise ChecksumError(
                f"{source.url}: expected sha256 {source.sha256}, got {actual}. "
                "Upstream changed: review the new file, then update the pin in lamp/sources.py."
            )
        path.parent.mkdir(parents=True, exist_ok=True)
        partial = path.with_suffix(".partial")
        partial.write_bytes(data)
        partial.replace(path)


def load_source(cache_dir: Path, source: Source) -> Complete:
    """Read a cached source, refusing one that is missing or no longer matches its pin."""
    try:
        return parse_complete(read_pinned(cache_dir, source))
    except ValidationError as error:
        path = cache_path(cache_dir, source)
        raise SourceError(f"{path} doesn't match the source models: {error}") from error


def read_pinned(cache_dir: Path, source: Pinned) -> bytes:
    """A cached source's bytes, read once, so the checksum covers exactly what is parsed."""
    path = cache_path(cache_dir, source)
    if not path.exists():
        raise SourceError(f"{path} is missing: run `uv run lamp ingest` first.")
    data = path.read_bytes()
    if _sha256(data) != source.sha256:
        raise SourceError(f"{path} doesn't match its pin: run `uv run lamp ingest` again.")
    return data
