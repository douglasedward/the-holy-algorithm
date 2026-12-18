"""`lamp ingest`: unpack each pinned source into the cache, checking its checksum.

The sources are committed under pipeline/sources/, so this never uses the network and a
clean clone always builds the same text. Everything later reads the cache.
"""

import gzip
import hashlib
import zlib
from collections.abc import Iterable
from pathlib import Path
from typing import Protocol

from pydantic import ValidationError

from lamp.helloao import Complete, parse_complete
from lamp.sources import Source


class Pinned(Protocol):
    """A file published at `url` and cached at `cache_name`, pinned by its SHA-256."""

    @property
    def url(self) -> str: ...

    @property
    def sha256(self) -> str: ...

    @property
    def cache_name(self) -> str: ...


class SourceError(Exception):
    """A source that isn't available as pinned."""


class ChecksumError(SourceError):
    """A committed source whose bytes don't match the pinned SHA-256."""


def cache_path(cache_dir: Path, source: Pinned) -> Path:
    return cache_dir / source.cache_name


def source_path(sources_dir: Path, source: Pinned) -> Path:
    """Where a source is committed. The large JSON files are gzipped."""
    name = source.cache_name
    return sources_dir / (f"{name}.gz" if name.endswith(".json") else name)


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _read_committed(path: Path) -> bytes:
    if not path.exists():
        raise SourceError(f"{path} is missing: see sources/README.md.")
    data = path.read_bytes()
    if path.suffix != ".gz":
        return data
    try:
        return gzip.decompress(data)
    except (OSError, EOFError, zlib.error) as error:
        raise SourceError(f"{path} isn't a complete gzip file: {error}") from error


def ingest(sources: Iterable[Pinned], cache_dir: Path, sources_dir: Path) -> None:
    """Make sure every source is cached with its pinned checksum; unpack what isn't."""
    for source in sources:
        path = cache_path(cache_dir, source)
        if path.exists() and _sha256(path.read_bytes()) == source.sha256:
            continue
        committed = source_path(sources_dir, source)
        data = _read_committed(committed)
        actual = _sha256(data)
        if actual != source.sha256:
            raise ChecksumError(
                f"{committed}: expected sha256 {source.sha256}, got {actual}. "
                "A re-pin updates the file and the pin together: see sources/README.md."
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
