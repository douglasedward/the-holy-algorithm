"""`lamp load`: write the Bible and dataset credit tables in Postgres to match the
normalized text and the pinned datasets.

The schema belongs to apps/api (drizzle migrations); this step only writes rows. It first
checks that the live tables have exactly the columns in lamp.rows.TABLES and
lamp.credits.CREDIT_TABLES, so a schema change that the pipeline hasn't caught up with
fails loudly instead of loading half a row.

The load is a merge, in one transaction: the rows are copied into temporary tables, then
stale rows are deleted (children first), new rows inserted and changed rows updated
(parents first). Running it twice changes nothing the second time, and rows that didn't
change are never rewritten, so later tables can refer to verses safely.
"""

from collections.abc import Sequence
from dataclasses import dataclass

import psycopg
from psycopg import sql
from pydantic import BaseModel

from lamp.credits import CREDIT_TABLES, CreditRows
from lamp.rows import TABLES, BibleRows, Table, values

# Every table `lamp load` writes, parents before children: the order to insert in (and the
# reverse to delete in).
LOAD_TABLES: tuple[Table, ...] = (*TABLES, *CREDIT_TABLES)

MIGRATE_HINT = "run `pnpm --filter @lamp/api db:migrate` against this database first"


class LoadError(Exception):
    pass


@dataclass(frozen=True, slots=True)
class TableCounts:
    rows: int
    inserted: int
    updated: int
    deleted: int

    @property
    def changed(self) -> bool:
        return bool(self.inserted or self.updated or self.deleted)


def check_schema(conn: psycopg.Connection) -> None:
    """Fail unless every table exists with exactly the columns the pipeline writes."""
    found: dict[str, list[str]] = {}
    for table, column in conn.execute(
        "SELECT table_name, column_name FROM information_schema.columns "
        "WHERE table_schema = 'public' AND table_name = ANY(%s) "
        "ORDER BY table_name, ordinal_position",
        ([t.name for t in LOAD_TABLES],),
    ):
        found.setdefault(table, []).append(column)
    for table in LOAD_TABLES:
        columns = found.get(table.name)
        if columns is None:
            raise LoadError(f"table {table.name} doesn't exist: {MIGRATE_HINT}")
        if tuple(columns) != table.columns:
            raise LoadError(
                f"table {table.name} has columns {columns}, the pipeline writes "
                f"{list(table.columns)}: update the pipeline's table list with the schema "
                f"(lamp/rows.py or lamp/credits.py), or {MIGRATE_HINT}"
            )


def _incoming(table: Table) -> sql.Identifier:
    return sql.Identifier(f"incoming_{table.name}")


def _key_match(table: Table, left: str, right: str) -> sql.Composable:
    return sql.SQL(" AND ").join(
        sql.SQL("{}.{} = {}.{}").format(
            sql.Identifier(left), sql.Identifier(c), sql.Identifier(right), sql.Identifier(c)
        )
        for c in table.key
    )


def _stage(conn: psycopg.Connection, table: Table, rows: Sequence[BaseModel]) -> None:
    columns = sql.SQL(", ").join(map(sql.Identifier, table.columns))
    conn.execute(
        sql.SQL(
            "CREATE TEMPORARY TABLE {} ON COMMIT DROP AS SELECT {} FROM {} WITH NO DATA"
        ).format(_incoming(table), columns, sql.Identifier(table.name))
    )
    with (
        conn.cursor() as cur,
        cur.copy(sql.SQL("COPY {} ({}) FROM STDIN").format(_incoming(table), columns)) as copy,
    ):
        for row in rows:
            copy.write_row(values(table, row))


def _delete_stale(conn: psycopg.Connection, table: Table) -> int:
    cur = conn.execute(
        sql.SQL("DELETE FROM {} AS t WHERE NOT EXISTS (SELECT 1 FROM {} AS i WHERE {})").format(
            sql.Identifier(table.name), _incoming(table), _key_match(table, "i", "t")
        )
    )
    return cur.rowcount


def _upsert(conn: psycopg.Connection, table: Table) -> tuple[int, int]:
    """Insert new rows and update changed ones; return (inserted, updated)."""
    columns = sql.SQL(", ").join(map(sql.Identifier, table.columns))
    rest = [c for c in table.columns if c not in table.key]
    query = sql.SQL(
        "INSERT INTO {table} AS t ({columns}) SELECT {columns} FROM {incoming} "
        "ON CONFLICT ({key}) DO UPDATE SET {assign} "
        "WHERE ({current}) IS DISTINCT FROM ({excluded}) "
        "RETURNING (xmax = 0) AS inserted"
    ).format(
        table=sql.Identifier(table.name),
        columns=columns,
        incoming=_incoming(table),
        key=sql.SQL(", ").join(map(sql.Identifier, table.key)),
        assign=sql.SQL(", ").join(
            sql.SQL("{} = EXCLUDED.{}").format(sql.Identifier(c), sql.Identifier(c)) for c in rest
        ),
        current=sql.SQL(", ").join(sql.SQL("t.{}").format(sql.Identifier(c)) for c in rest),
        excluded=sql.SQL(", ").join(sql.SQL("EXCLUDED.{}").format(sql.Identifier(c)) for c in rest),
    )
    results = [inserted for (inserted,) in conn.execute(query).fetchall()]
    return sum(results), len(results) - sum(results)


def load(conn: psycopg.Connection, rows: BibleRows, credits: CreditRows) -> dict[str, TableCounts]:
    """Make the Bible and credit tables match the rows, in one transaction.

    Returns counts per table, in LOAD_TABLES order.
    """
    incoming: dict[str, Sequence[BaseModel]] = {
        **{t.name: rows.table(t.name) for t in TABLES},
        **{t.name: credits.table(t.name) for t in CREDIT_TABLES},
    }
    try:
        with conn.transaction():
            check_schema(conn)
            for table in LOAD_TABLES:
                _stage(conn, table, incoming[table.name])
            deleted = {t.name: _delete_stale(conn, t) for t in reversed(LOAD_TABLES)}
            counts: dict[str, TableCounts] = {}
            for table in LOAD_TABLES:
                inserted, updated = _upsert(conn, table)
                counts[table.name] = TableCounts(
                    rows=len(incoming[table.name]),
                    inserted=inserted,
                    updated=updated,
                    deleted=deleted[table.name],
                )
            return counts
    except psycopg.Error as error:
        raise LoadError(f"Postgres: {error}") from error


def connect(url: str) -> psycopg.Connection:
    try:
        return psycopg.connect(url, connect_timeout=15)
    except psycopg.Error as error:
        raise LoadError(f"can't connect to Postgres: {error}") from error
