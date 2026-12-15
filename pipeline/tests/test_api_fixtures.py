"""The API's sample rows (fixtures/api/bible-sample.json) are still pipeline output.

They're written from out/bible, which CI doesn't have, so these tests check the committed
file against what CI does have: the golden Philippians 4, the pinned credit, and the row
models `lamp load` writes.
"""

import json
from typing import Any

import pytest
from pydantic import BaseModel

from lamp.bible import Chapter
from lamp.credits import CREDIT_TABLES, DatasetFileRow, DatasetRow, credit_rows
from lamp.rows import TABLES, BookRow, ChapterRow, TranslationRow, VerseRow, book_rows
from lamp.sources import HOLY_ALGORITHM
from tests.fixtures.write_api_fixtures import API_SAMPLE, SAMPLE_CHAPTERS
from tests.test_golden import CASES, GOLDEN

MODELS: dict[str, type[BaseModel]] = {
    "translations": TranslationRow,
    "books": BookRow,
    "chapters": ChapterRow,
    "verses": VerseRow,
    "datasets": DatasetRow,
    "dataset_files": DatasetFileRow,
}


@pytest.fixture(scope="module")
def tables() -> dict[str, list[dict[str, Any]]]:
    data: dict[str, list[dict[str, Any]]] = json.loads(API_SAMPLE.read_text("utf-8"))
    return data


def test_it_has_every_table_load_writes_with_valid_rows(
    tables: dict[str, list[dict[str, Any]]],
) -> None:
    assert list(tables) == [t.name for t in (*TABLES, *CREDIT_TABLES)]
    for name, rows in tables.items():
        for row in rows:
            MODELS[name].model_validate(row)


def test_it_holds_the_sample_chapters_in_all_three_translations(
    tables: dict[str, list[dict[str, Any]]],
) -> None:
    assert [t["id"] for t in tables["translations"]] == ["BSB", "KJV", "WEB"]
    for translation in ("BSB", "KJV", "WEB"):
        chapters = {c["osis"] for c in tables["chapters"] if c["translation_id"] == translation}
        assert chapters == set(SAMPLE_CHAPTERS)


def test_it_has_every_book(tables: dict[str, list[dict[str, Any]]]) -> None:
    assert tables["books"] == [b.model_dump() for b in book_rows()]


@pytest.mark.parametrize(("helloao_id", "translation"), CASES)
def test_philippians_4_is_the_golden_text(
    tables: dict[str, list[dict[str, Any]]], helloao_id: str, translation: str
) -> None:
    golden = Chapter.model_validate_json((GOLDEN / f"PHP.4.{translation}.json").read_bytes())
    verses = [
        (v["osis"], v["text"], v["omitted"])
        for v in tables["verses"]
        if v["translation_id"] == translation and v["book_id"] == "PHP"
    ]
    assert verses == [(v.osis, v.text, v.omitted) for v in golden.verses]


def test_acts_8_37_is_omitted_in_bsb_and_web_only(
    tables: dict[str, list[dict[str, Any]]],
) -> None:
    omitted = {v["translation_id"] for v in tables["verses"] if v["osis"] == "ACT.8.37"}
    assert omitted == {"BSB", "KJV", "WEB"}
    assert {
        v["translation_id"] for v in tables["verses"] if v["osis"] == "ACT.8.37" and v["omitted"]
    } == {"BSB", "WEB"}


def test_psalms_34_and_35_have_superscriptions(tables: dict[str, list[dict[str, Any]]]) -> None:
    for chapter in tables["chapters"]:
        if chapter["osis"] in ("PSA.34", "PSA.35"):
            assert chapter["superscription"]


def test_the_credit_is_the_pinned_one(tables: dict[str, list[dict[str, Any]]]) -> None:
    rows = credit_rows([HOLY_ALGORITHM])
    assert tables["datasets"] == [r.model_dump() for r in rows.datasets]
    assert tables["dataset_files"] == [r.model_dump() for r in rows.dataset_files]
