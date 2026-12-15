"""`lamp pack` against Postgres: it copies the current version's bytes, or nothing.

The pack bodies here are small stand-ins written by the test; the real ones are built and
checked by the API's publish service.
"""

import hashlib
import json
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path

import psycopg
import pytest

from lamp.pack import (
    LEGACY_PACK_NAMES,
    PACK_NAMES,
    PackError,
    current_version,
    write_bundled_packs,
)
from tests.postgres_fixtures import URL, fresh_schema, needs_postgres

pytestmark = needs_postgres

PUBLISHED = datetime(2026, 12, 15, 10, 30, tzinfo=UTC)


@pytest.fixture
def conn() -> Iterator[psycopg.Connection]:
    assert URL
    with psycopg.connect(URL, autocommit=True) as conn:
        fresh_schema(conn)
        yield conn


def body(name: str, version: int) -> str:
    return json.dumps({"format": 1, "name": name, "version": version}) + "\n"


def publish(
    conn: psycopg.Connection,
    version: int,
    *,
    current: bool,
    names: tuple[str, ...] = PACK_NAMES,
) -> None:
    conn.execute(
        "INSERT INTO pack_versions (version, published_at, current) VALUES (%s, %s, %s)",
        (version, PUBLISHED, current),
    )
    for name in names:
        text = body(name, version)
        conn.execute(
            "INSERT INTO pack_files (version, name, url, sha256, bytes, body) "
            "VALUES (%s, %s, %s, %s, %s, %s)",
            (
                version,
                name,
                f"https://blob.example/packs/{version}/{name}.json",
                hashlib.sha256(text.encode()).hexdigest(),
                len(text.encode()),
                text,
            ),
        )


def test_no_published_version_copies_nothing(conn: psycopg.Connection) -> None:
    assert current_version(conn) is None


def test_the_current_version_is_copied_byte_for_byte(
    conn: psycopg.Connection, tmp_path: Path
) -> None:
    publish(conn, 1, current=False)
    publish(conn, 2, current=True)
    (tmp_path / "old.json").write_text("{}")

    pack = current_version(conn)
    assert pack is not None
    write_bundled_packs(pack, tmp_path)

    assert sorted(p.name for p in tmp_path.iterdir()) == sorted(
        [f"{n}.json" for n in PACK_NAMES] + ["manifest.json"]
    )
    assert (tmp_path / "votd.json").read_text() == body("votd", 2)
    manifest = json.loads((tmp_path / "manifest.json").read_text())
    assert manifest["version"] == 2
    assert manifest["publishedAt"] == "2026-12-15T10:30:00.000Z"
    assert [f["name"] for f in manifest["files"]] == list(PACK_NAMES)
    assert manifest["files"][0]["url"] == "https://blob.example/packs/2/moments.json"


def test_a_legacy_version_is_copied_in_its_original_order(
    conn: psycopg.Connection, tmp_path: Path
) -> None:
    publish(conn, 1, current=True, names=LEGACY_PACK_NAMES)
    (tmp_path / "notes.json").write_text("stale")

    pack = current_version(conn)
    assert pack is not None
    write_bundled_packs(pack, tmp_path)

    assert sorted(p.name for p in tmp_path.iterdir()) == sorted(
        [f"{name}.json" for name in LEGACY_PACK_NAMES] + ["manifest.json"]
    )
    manifest = json.loads((tmp_path / "manifest.json").read_text())
    assert [file["name"] for file in manifest["files"]] == list(LEGACY_PACK_NAMES)


def test_a_body_that_does_not_match_its_hash_stops_the_copy(conn: psycopg.Connection) -> None:
    publish(conn, 1, current=True)
    conn.execute("UPDATE pack_files SET sha256 = repeat('0', 64) WHERE name = 'votd'")
    with pytest.raises(PackError, match=r"votd\.json doesn't match its hash"):
        current_version(conn)


def test_an_unknown_file_stops_the_copy(conn: psycopg.Connection) -> None:
    publish(conn, 1, current=True)
    conn.execute(
        "INSERT INTO pack_files (version, name, url, sha256, bytes, body) "
        "VALUES (1, 'kids', 'u', repeat('0', 64), 2, '{}')"
    )
    with pytest.raises(PackError, match=r"doesn't know: \['kids'\]"):
        current_version(conn)


def test_a_partial_current_version_stops_the_copy(conn: psycopg.Connection) -> None:
    publish(conn, 1, current=True, names=PACK_NAMES[:-1])
    with pytest.raises(PackError, match=r"missing \['context'\]"):
        current_version(conn)
