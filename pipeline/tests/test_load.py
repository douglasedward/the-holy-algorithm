"""`lamp load` against a real Postgres, with the schema from the drizzle migrations.

These tests need TEST_DATABASE_URL, a database they may wipe: the `lamp_test` database
of the repo's docker-compose.yml (`docker compose up -d`), or CI's service container. They
are skipped without it. Each test drops and recreates the public schema, then applies
apps/api/src/db/migrations in journal order, so the pipeline is always tested against
the schema the API ships.
"""

import json
import os
from collections.abc import Iterator
from pathlib import Path

import psycopg
import pytest

from lamp.credits import CreditRows, credit_rows
from lamp.load import LoadError, TableCounts, load
from lamp.rows import BibleRows, VerseRow, bible_rows
from lamp.sources import HOLY_ALGORITHM
from tests.bible_fixtures import sample_texts

MIGRATIONS = Path(__file__).resolve().parents[2] / "apps" / "api" / "src" / "db" / "migrations"
URL = os.environ.get("TEST_DATABASE_URL")
CREDITS = credit_rows([HOLY_ALGORITHM])

pytestmark = pytest.mark.skipif(
    not URL, reason="TEST_DATABASE_URL isn't set (see docker-compose.yml at the repo root)"
)


def apply_migrations(conn: psycopg.Connection) -> None:
    journal = json.loads((MIGRATIONS / "meta" / "_journal.json").read_text("utf-8"))
    for entry in sorted(journal["entries"], key=lambda e: e["idx"]):
        script = (MIGRATIONS / f"{entry['tag']}.sql").read_text("utf-8")
        for statement in script.split("--> statement-breakpoint"):
            if statement.strip():
                conn.execute(statement.encode())


@pytest.fixture
def conn() -> Iterator[psycopg.Connection]:
    assert URL
    with psycopg.connect(URL, autocommit=True) as conn:
        conn.execute("DROP SCHEMA public CASCADE")
        conn.execute("CREATE SCHEMA public")
        apply_migrations(conn)
        yield conn


@pytest.fixture
def rows() -> BibleRows:
    return bible_rows(sample_texts())


def counts(result: dict[str, TableCounts]) -> dict[str, tuple[int, int, int]]:
    return {t: (c.inserted, c.updated, c.deleted) for t, c in result.items()}


def test_a_first_load_inserts_every_row(conn: psycopg.Connection, rows: BibleRows) -> None:
    result = load(conn, rows, CREDITS)
    assert counts(result) == {
        "translations": (3, 0, 0),
        "books": (66, 0, 0),
        "chapters": (len(rows.chapters), 0, 0),
        "verses": (len(rows.verses), 0, 0),
        "datasets": (1, 0, 0),
        "dataset_files": (4, 0, 0),
    }
    stored = conn.execute(
        "SELECT translation_id, book_id, chapter, verse, osis, text, omitted FROM verses "
        "ORDER BY translation_id, osis"
    ).fetchall()
    expected = sorted(
        (v.translation_id, v.book_id, v.chapter, v.verse, v.osis, v.text, v.omitted)
        for v in rows.verses
    )
    assert sorted(stored) == expected


def test_loading_again_changes_nothing(conn: psycopg.Connection, rows: BibleRows) -> None:
    load(conn, rows, CREDITS)
    result = load(conn, rows, CREDITS)
    assert not any(c.changed for c in result.values())


def test_a_changed_verse_is_updated_in_place(conn: psycopg.Connection, rows: BibleRows) -> None:
    load(conn, rows, CREDITS)
    first = rows.verses[0]
    edited = first.model_copy(update={"text": f"{first.text} (edited)"})
    changed = BibleRows(
        translations=rows.translations,
        books=rows.books,
        chapters=rows.chapters,
        verses=(edited, *rows.verses[1:]),
    )
    result = load(conn, changed, CREDITS)
    assert counts(result)["verses"] == (0, 1, 0)
    assert not result["chapters"].changed
    (text,) = conn.execute(
        "SELECT text FROM verses WHERE translation_id = %s AND osis = %s",
        (first.translation_id, first.osis),
    ).fetchone() or (None,)
    assert text == edited.text


def test_rows_that_are_gone_are_deleted(conn: psycopg.Connection, rows: BibleRows) -> None:
    load(conn, rows, CREDITS)
    fewer = BibleRows(
        translations=rows.translations[:1],
        books=rows.books,
        chapters=tuple(c for c in rows.chapters if c.translation_id == "BSB"),
        verses=tuple(v for v in rows.verses if v.translation_id == "BSB"),
    )
    result = load(conn, fewer, CREDITS)
    assert counts(result)["translations"] == (0, 0, 2)
    assert result["verses"].deleted == len(rows.verses) - len(fewer.verses)
    (left,) = conn.execute("SELECT count(*) FROM verses").fetchone() or (0,)
    assert left == len(fewer.verses)


def test_a_rejected_row_rolls_back_the_whole_load(
    conn: psycopg.Connection, rows: BibleRows
) -> None:
    load(conn, rows, CREDITS)
    first = rows.verses[0]
    # Passes the Python model, fails the table's check: not omitted, but no text.
    bad = VerseRow.model_construct(**{**first.model_dump(), "text": None})
    broken = BibleRows(
        translations=rows.translations,
        books=rows.books,
        chapters=rows.chapters,
        verses=(bad, *rows.verses[1:]),
    )
    with pytest.raises(LoadError, match="verses_text_check"):
        load(conn, broken, CREDITS)
    (text,) = conn.execute(
        "SELECT text FROM verses WHERE translation_id = %s AND osis = %s",
        (first.translation_id, first.osis),
    ).fetchone() or (None,)
    assert text == first.text


def test_a_database_without_the_tables_says_to_migrate(rows: BibleRows) -> None:
    assert URL
    with psycopg.connect(URL, autocommit=True) as conn:
        conn.execute("DROP SCHEMA public CASCADE")
        conn.execute("CREATE SCHEMA public")
        with pytest.raises(LoadError, match="db:migrate"):
            load(conn, rows, CREDITS)


def test_a_schema_the_pipeline_does_not_know_fails(
    conn: psycopg.Connection, rows: BibleRows
) -> None:
    conn.execute("ALTER TABLE verses ADD COLUMN note text")
    with pytest.raises(LoadError, match="has columns"):
        load(conn, rows, CREDITS)


# --- Dataset credits -----------------------------------------------------------------------


def test_the_holy_algorithm_credit_is_stored(conn: psycopg.Connection, rows: BibleRows) -> None:
    load(conn, rows, CREDITS)
    stored = conn.execute(
        "SELECT id, title, creator, homepage, version, doi, license, license_url, credit "
        "FROM datasets"
    ).fetchall()
    assert stored == [
        (
            "holy_algorithm",
            HOLY_ALGORITHM.title,
            "Holy Algorithm",
            "https://holyalgorithm.app",
            "1.0",
            "10.5281/zenodo.25138091",
            "CC BY 4.0",
            "https://creativecommons.org/licenses/by/4.0/",
            "Topic data: Holy Algorithm (holyalgorithm.app), CC BY 4.0",
        )
    ]
    files = conn.execute(
        'SELECT dataset_id, name, url, sha256 FROM dataset_files ORDER BY name COLLATE "C"'
    ).fetchall()
    assert files == sorted(
        ("holy_algorithm", f.name, f.url, f.sha256) for f in HOLY_ALGORITHM.files
    )


def test_a_re_pin_updates_the_credit_in_place(conn: psycopg.Connection, rows: BibleRows) -> None:
    load(conn, rows, CREDITS)
    dataset = CREDITS.datasets[0].model_copy(update={"version": "1.1"})
    first, *rest = CREDITS.dataset_files
    repinned = CreditRows(
        datasets=(dataset,),
        dataset_files=(first.model_copy(update={"sha256": "0" * 64}), *rest),
    )
    result = load(conn, rows, repinned)
    assert counts(result)["datasets"] == (0, 1, 0)
    assert counts(result)["dataset_files"] == (0, 1, 0)
    assert not result["verses"].changed
    (version,) = conn.execute("SELECT version FROM datasets").fetchone() or (None,)
    assert version == "1.1"


def test_a_file_no_longer_pinned_is_deleted(conn: psycopg.Connection, rows: BibleRows) -> None:
    load(conn, rows, CREDITS)
    fewer = CreditRows(datasets=CREDITS.datasets, dataset_files=CREDITS.dataset_files[1:])
    result = load(conn, rows, fewer)
    assert counts(result)["dataset_files"] == (0, 0, 1)
    (left,) = conn.execute("SELECT count(*) FROM dataset_files").fetchone() or (0,)
    assert left == len(CREDITS.dataset_files) - 1


def test_a_dataset_no_longer_credited_is_deleted_with_its_files(
    conn: psycopg.Connection, rows: BibleRows
) -> None:
    load(conn, rows, CREDITS)
    result = load(conn, rows, CreditRows(datasets=(), dataset_files=()))
    assert counts(result)["datasets"] == (0, 0, 1)
    assert counts(result)["dataset_files"] == (0, 0, len(CREDITS.dataset_files))


def test_a_rejected_credit_rolls_back_the_bible_too(
    conn: psycopg.Connection, rows: BibleRows
) -> None:
    first = rows.verses[0]
    edited = first.model_copy(update={"text": f"{first.text} (edited)"})
    changed = BibleRows(
        translations=rows.translations,
        books=rows.books,
        chapters=rows.chapters,
        verses=(edited, *rows.verses[1:]),
    )
    file, *rest = CREDITS.dataset_files
    # Passes the Python model, fails the table's check: not a SHA-256.
    bad = CreditRows(
        datasets=CREDITS.datasets,
        dataset_files=(file.model_copy(update={"sha256": "not-a-hash"}), *rest),
    )
    with pytest.raises(LoadError, match="dataset_files_sha256_check"):
        load(conn, changed, bad)
    (verses,) = conn.execute("SELECT count(*) FROM verses").fetchone() or (0,)
    assert verses == 0


def test_a_credit_schema_the_pipeline_does_not_know_fails(
    conn: psycopg.Connection, rows: BibleRows
) -> None:
    conn.execute("ALTER TABLE datasets ADD COLUMN logo text")
    with pytest.raises(LoadError, match="table datasets has columns"):
        load(conn, rows, CREDITS)
