import sqlite3
from pathlib import Path

import pytest

from lamp.bible import Chapter
from lamp.bible_db import SCHEMA_VERSION, BibleDbError, build_bible_db
from lamp.rows import TABLES, BibleRows, bible_rows
from tests.bible_fixtures import sample_texts

GOLDEN = Path(__file__).resolve().parent / "fixtures" / "golden"


@pytest.fixture
def rows() -> BibleRows:
    return bible_rows(sample_texts())


def build(rows: BibleRows, path: Path) -> sqlite3.Connection:
    build_bible_db(rows, path)
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


def test_it_holds_every_row(rows: BibleRows, tmp_path: Path) -> None:
    con = build(rows, tmp_path / "bible.db")
    for table in TABLES:
        (count,) = con.execute(f"SELECT count(*) FROM {table.name}").fetchone()
        assert count == len(rows.table(table.name)), table.name


def test_the_columns_match_the_postgres_tables(rows: BibleRows, tmp_path: Path) -> None:
    con = build(rows, tmp_path / "bible.db")
    for table in TABLES:
        columns = tuple(r[1] for r in con.execute(f"PRAGMA table_info({table.name})"))
        assert columns == table.columns


def test_it_holds_only_the_bible_tables(rows: BibleRows, tmp_path: Path) -> None:
    # The dataset credits stay in Postgres; the app gets them from pack metadata.
    con = build(rows, tmp_path / "bible.db")
    names = {r[0] for r in con.execute("SELECT name FROM sqlite_schema WHERE type = 'table'")}
    assert names == {t.name for t in TABLES}


def test_it_records_the_schema_version(rows: BibleRows, tmp_path: Path) -> None:
    con = build(rows, tmp_path / "bible.db")
    assert con.execute("PRAGMA user_version").fetchone() == (SCHEMA_VERSION,)


@pytest.mark.parametrize("translation", ["BSB", "KJV", "WEB"])
def test_philippians_4_is_the_golden_text(
    rows: BibleRows, tmp_path: Path, translation: str
) -> None:
    golden = Chapter.model_validate_json((GOLDEN / f"PHP.4.{translation}.json").read_bytes())
    con = build(rows, tmp_path / "bible.db")
    stored = con.execute(
        "SELECT osis, text FROM verses WHERE translation_id = ? AND book_id = 'PHP' "
        "AND chapter = 4 ORDER BY verse",
        (translation,),
    ).fetchall()
    assert stored == [(v.osis, v.text) for v in golden.verses]


def test_an_omitted_verse_has_no_text(rows: BibleRows, tmp_path: Path) -> None:
    con = build(rows, tmp_path / "bible.db")
    found = dict(
        con.execute(
            "SELECT translation_id, text IS NULL AND omitted = 1 FROM verses "
            "WHERE osis = 'ACT.8.37'"
        ).fetchall()
    )
    assert found == {"BSB": 1, "KJV": 0, "WEB": 1}


def test_a_range_reads_in_verse_order(rows: BibleRows, tmp_path: Path) -> None:
    con = build(rows, tmp_path / "bible.db")
    found = con.execute(
        "SELECT osis FROM verses WHERE translation_id = 'BSB' AND book_id = 'PHP' "
        "AND (chapter, verse) BETWEEN (4, 6) AND (4, 7) ORDER BY chapter, verse"
    ).fetchall()
    assert found == [("PHP.4.6",), ("PHP.4.7",)]


def test_the_same_rows_give_the_same_bytes(rows: BibleRows, tmp_path: Path) -> None:
    build_bible_db(rows, tmp_path / "a.db")
    build_bible_db(rows, tmp_path / "b.db")
    assert (tmp_path / "a.db").read_bytes() == (tmp_path / "b.db").read_bytes()


def test_a_rebuild_replaces_the_file_and_leaves_nothing_behind(
    rows: BibleRows, tmp_path: Path
) -> None:
    path = tmp_path / "assets" / "bible.db"
    build_bible_db(rows, path)
    build_bible_db(rows, path)
    assert sorted(p.name for p in path.parent.iterdir()) == ["bible.db"]


def test_a_failed_build_keeps_the_old_file(rows: BibleRows, tmp_path: Path) -> None:
    path = tmp_path / "bible.db"
    build_bible_db(rows, path)
    before = path.read_bytes()
    # A verse whose chapter row is missing breaks the foreign key.
    broken = BibleRows(
        translations=rows.translations,
        books=rows.books,
        chapters=rows.chapters[1:],
        verses=rows.verses,
    )
    with pytest.raises(BibleDbError):
        build_bible_db(broken, path)
    assert path.read_bytes() == before
    assert sorted(p.name for p in tmp_path.iterdir()) == ["bible.db"]
