"""`lamp pack`: copy the current published pack version into the app's bundled set.

Packs are built and published by the API's publish service (apps/api/src/services/
publish.ts), never here. This only copies the current version's files, exactly as
published, from `pack_files` into apps/mobile/assets/packs/, with a manifest.json, so
the app works offline from install. See "Moments Content and Packs" in
context/architecture.md.
"""

import hashlib
import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import psycopg

# Current pack files in manifest order (PackName in packages/shared).
PACK_NAMES: tuple[str, ...] = (
    "moments",
    "votd",
    "helplines",
    "sources",
    "notes",
    "context",
)
LEGACY_PACK_NAMES: tuple[str, ...] = ("moments", "votd", "helplines", "sources")


class PackError(Exception):
    """The current version can't be copied."""


@dataclass(frozen=True)
class PackFile:
    name: str
    url: str
    sha256: str
    bytes: int
    body: str


@dataclass(frozen=True)
class PackVersion:
    version: int
    published_at: datetime
    files: list[PackFile]


def current_version(conn: psycopg.Connection) -> PackVersion | None:
    row = conn.execute("SELECT version, published_at FROM pack_versions WHERE current").fetchone()
    if row is None:
        return None
    version, published_at = row
    files = {
        name: PackFile(name, url, sha256, size, body)
        for name, url, sha256, size, body in conn.execute(
            "SELECT name, url, sha256, bytes, body FROM pack_files WHERE version = %s",
            (version,),
        )
    }
    unknown = sorted(set(files) - set(PACK_NAMES))
    if unknown:
        raise PackError(f"version {version} has files lamp pack doesn't know: {unknown}")
    if set(files) == set(PACK_NAMES):
        names = PACK_NAMES
    elif set(files) == set(LEGACY_PACK_NAMES):
        names = LEGACY_PACK_NAMES
    else:
        missing = [name for name in PACK_NAMES if name not in files]
        raise PackError(f"version {version} is missing {missing}")
    for f in files.values():
        data = f.body.encode()
        if hashlib.sha256(data).hexdigest() != f.sha256 or len(data) != f.bytes:
            raise PackError(f"version {version}: {f.name}.json doesn't match its hash")
    return PackVersion(version, published_at, [files[name] for name in names])


def _iso(moment: datetime) -> str:
    # The form JavaScript's toISOString gives, as the API's manifest does.
    return moment.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def manifest(pack: PackVersion) -> str:
    body = {
        "version": pack.version,
        "publishedAt": _iso(pack.published_at),
        "files": [
            {"name": f.name, "url": f.url, "sha256": f.sha256, "bytes": f.bytes} for f in pack.files
        ],
    }
    return json.dumps(body, indent=2) + "\n"


def _write(path: Path, text: str) -> None:
    tmp = path.with_name(f".{path.name}.tmp")
    tmp.write_text(text, encoding="utf-8", newline="")
    tmp.replace(path)


def write_bundled_packs(pack: PackVersion, out_dir: Path) -> None:
    """Each file's exact published bytes, then manifest.json; stale files are removed."""
    out_dir.mkdir(parents=True, exist_ok=True)
    for f in pack.files:
        _write(out_dir / f"{f.name}.json", f.body)
    _write(out_dir / "manifest.json", manifest(pack))
    keep = {f"{f.name}.json" for f in pack.files} | {"manifest.json"}
    for stale in out_dir.glob("*.json"):
        if stale.name not in keep:
            stale.unlink()
