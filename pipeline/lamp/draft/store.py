"""The `drafts` table, and the BSB text the model reads to judge fit.

apps/api owns the schema (`drafts` in src/db/schema.ts); this checks its columns before
writing, like `lamp load`.
"""

from dataclasses import dataclass
from datetime import datetime

import psycopg
from psycopg.types.json import Jsonb

from lamp.draft.errors import DraftError
from lamp.load import MIGRATE_HINT
from lamp.refs import BOOKS, parse_osis

DRAFT_COLUMNS: tuple[str, ...] = (
    "id",
    "kind",
    "group_key",
    "item_key",
    "position",
    "osis",
    "source",
    "rationale",
    "payload",
    "status",
    "model",
    "prompt_version",
    "run_id",
    "created_at",
    "reviewed_at",
)

MOMENT_VERSE = "moment_verse"
VOTD = "votd"
NOTE = "note"
CONTEXT = "context"


@dataclass(frozen=True)
class DraftRow:
    kind: str
    group_key: str
    item_key: str
    position: int
    osis: str
    source: str
    rationale: str
    model: str
    prompt_version: str
    run_id: str
    payload: dict[str, object] | None = None


@dataclass(frozen=True)
class Existing:
    item_key: str
    position: int
    osis: str
    status: str


def check_drafts_schema(conn: psycopg.Connection) -> None:
    columns = [
        name
        for (name,) in conn.execute(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND table_name = 'drafts' "
            "ORDER BY ordinal_position"
        )
    ]
    if not columns:
        raise DraftError(f"table drafts doesn't exist: {MIGRATE_HINT}")
    if tuple(columns) != DRAFT_COLUMNS:
        raise DraftError(
            f"table drafts has columns {columns}, lamp draft writes {list(DRAFT_COLUMNS)}: "
            f"update lamp/draft/store.py with the schema, or {MIGRATE_HINT}"
        )


@dataclass(frozen=True)
class Passage:
    text: str
    """The verses' BSB text, joined with spaces."""
    verses: int


def bsb_passages(conn: psycopg.Connection, osis_ids: list[str]) -> dict[str, Passage]:
    """The BSB text of each reference. One that has a missing or omitted verse is left out
    (`lamp validate` already requires text in all three translations)."""
    found: dict[str, Passage] = {}
    for osis in osis_ids:
        ref = parse_osis(osis)
        if ref.start.verse is None or ref.end.verse is None:
            continue
        rows = conn.execute(
            "SELECT chapter, verse, text FROM verses WHERE translation_id = 'BSB' AND book_id = %s "
            "AND (chapter, verse) >= (%s, %s) AND (chapter, verse) <= (%s, %s) "
            "ORDER BY chapter, verse",
            (ref.book, ref.start.chapter, ref.start.verse, ref.end.chapter, ref.end.verse),
        ).fetchall()
        maxima: dict[int, int] = dict(
            conn.execute(
                "SELECT chapter, max(verse) FROM verses "
                "WHERE translation_id = 'BSB' AND book_id = %s "
                "AND chapter BETWEEN %s AND %s GROUP BY chapter",
                (ref.book, ref.start.chapter, ref.end.chapter),
            ).fetchall()
        )
        book = next((b for b in BOOKS if b.id == ref.book), None)
        if book is None:
            continue
        expected: list[tuple[int, int]] = []
        for chapter in range(ref.start.chapter, ref.end.chapter + 1):
            verse_start = ref.start.verse if chapter == ref.start.chapter else 1
            verse_end = (
                ref.end.verse
                if chapter == ref.end.chapter and ref.end.verse is not None
                else maxima.get(chapter)
            )
            if verse_end is None:
                expected = []
                break
            for verse in range(verse_start, verse_end + 1):
                expected.append((chapter, verse))
        actual = {(chapter, verse): text for chapter, verse, text in rows}
        if any((chapter, verse) not in actual for chapter, verse in expected):
            continue
        texts = [actual[(chapter, verse)] for chapter, verse in expected]
        if texts and all(texts):
            found[osis] = Passage(" ".join(texts), len(texts))
    return found


def existing_rows(conn: psycopg.Connection, kind: str) -> dict[str, list[Existing]]:
    """Every row of a kind, by group, rejected ones included."""
    groups: dict[str, list[Existing]] = {}
    for group, item, position, osis, status in conn.execute(
        "SELECT group_key, item_key, position, osis, status FROM drafts WHERE kind = %s "
        "ORDER BY group_key, position, id",
        (kind,),
    ):
        groups.setdefault(group, []).append(Existing(item, position, osis, status))
    return groups


def replace_drafts(
    conn: psycopg.Connection, kind: str, group_key: str, rows: list[DraftRow], now: datetime
) -> int:
    """In one transaction: delete the group's rows still in `draft`, then insert `rows`.
    Approved and rejected rows are never touched. Returns the rows deleted."""
    with conn.transaction():
        conn.execute(
            "SELECT osis FROM drafts WHERE kind = %s AND group_key = %s FOR UPDATE",
            (kind, group_key),
        ).fetchall()
        new_ids = {row.osis for row in rows}
        rejected = {
            osis
            for (osis,) in conn.execute(
                "SELECT osis FROM drafts "
                "WHERE kind = %s AND group_key = %s AND status = 'rejected'",
                (kind, group_key),
            )
            if osis in new_ids
        }
        if rejected:
            raise DraftError(f"rejected references cannot be drafted: {sorted(rejected)}")
        deleted = conn.execute(
            "DELETE FROM drafts WHERE kind = %s AND group_key = %s AND status = 'draft'",
            (kind, group_key),
        ).rowcount
        with conn.cursor() as cur:
            cur.executemany(
                "INSERT INTO drafts (kind, group_key, item_key, position, osis, source, "
                "rationale, payload, model, prompt_version, run_id, created_at) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                [
                    (
                        r.kind,
                        r.group_key,
                        r.item_key,
                        r.position,
                        r.osis,
                        r.source,
                        r.rationale,
                        Jsonb(r.payload) if r.payload is not None else None,
                        r.model,
                        r.prompt_version,
                        r.run_id,
                        now,
                    )
                    for r in rows
                ],
            )
    return deleted
