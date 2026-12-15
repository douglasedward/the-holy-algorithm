"""A fresh Postgres schema from the drizzle migrations, for the tests that need one.

They need TEST_DATABASE_URL, a database they may wipe: the `lamp_test` database of the
repo's docker-compose.yml (`docker compose up -d`), or CI's service container. They are
skipped without it.
"""

import json
import os
from pathlib import Path

import psycopg
import pytest

MIGRATIONS = Path(__file__).resolve().parents[2] / "apps" / "api" / "src" / "db" / "migrations"
URL = os.environ.get("TEST_DATABASE_URL")

needs_postgres = pytest.mark.skipif(
    not URL, reason="TEST_DATABASE_URL isn't set (see docker-compose.yml at the repo root)"
)


def apply_migrations(conn: psycopg.Connection) -> None:
    journal = json.loads((MIGRATIONS / "meta" / "_journal.json").read_text("utf-8"))
    for entry in sorted(journal["entries"], key=lambda e: e["idx"]):
        script = (MIGRATIONS / f"{entry['tag']}.sql").read_text("utf-8")
        for statement in script.split("--> statement-breakpoint"):
            if statement.strip():
                conn.execute(statement.encode())


def fresh_schema(conn: psycopg.Connection) -> None:
    """Drop everything and apply the committed migrations, as the API ships them."""
    conn.execute("DROP SCHEMA public CASCADE")
    conn.execute("CREATE SCHEMA public")
    apply_migrations(conn)
