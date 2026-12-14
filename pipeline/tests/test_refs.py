"""lamp.refs against the cross-language fixture, also read by @lamp/shared/refs (Vitest)."""

import json
from pathlib import Path
from typing import Any, TypedDict, cast

import pytest

from lamp.refs import (
    BOOKS,
    RefError,
    contains,
    format_osis,
    format_reference,
    parse_osis,
    parse_reference,
)

FIXTURE_PATH = Path(__file__).resolve().parents[2] / "fixtures" / "refs.json"


class FormatCase(TypedDict):
    osis: str
    display: str


class ParseCase(TypedDict):
    input: str
    osis: str


class InvalidCase(TypedDict):
    input: str
    error: str


class ContainsCase(TypedDict):
    outer: str
    inner: str
    expected: bool


FIXTURE = cast(dict[str, Any], json.loads(FIXTURE_PATH.read_text(encoding="utf-8")))
FORMAT = cast(list[FormatCase], FIXTURE["format"])
PARSE = cast(list[ParseCase], FIXTURE["parse"])
INVALID_OSIS = cast(list[InvalidCase], FIXTURE["invalidOsis"])
INVALID_REFERENCE = cast(list[InvalidCase], FIXTURE["invalidReference"])
CONTAINS = cast(list[ContainsCase], FIXTURE["contains"])
NAMES = [
    (name, book["id"])
    for book in cast(list[dict[str, Any]], FIXTURE["books"])
    for name in [book["id"], book["name"], *book["aliases"]]
]


def test_book_table_matches_the_fixture() -> None:
    table = [
        {"id": b.id, "name": b.name, "chapters": b.chapters, "aliases": list(b.aliases)}
        for b in BOOKS
    ]
    assert table == FIXTURE["books"]


@pytest.mark.parametrize(("name", "book_id"), NAMES, ids=[repr(n) for n, _ in NAMES])
def test_every_name_resolves_to_its_book(name: str, book_id: str) -> None:
    assert parse_reference(f"{name} 1:1").book == book_id


@pytest.mark.parametrize("case", FORMAT, ids=[c["osis"] for c in FORMAT])
def test_formats_the_id_for_display(case: FormatCase) -> None:
    assert format_reference(parse_osis(case["osis"])) == case["display"]


@pytest.mark.parametrize("case", FORMAT, ids=[c["osis"] for c in FORMAT])
def test_round_trips_the_id(case: FormatCase) -> None:
    assert format_osis(parse_osis(case["osis"])) == case["osis"]


@pytest.mark.parametrize("case", FORMAT, ids=[c["display"] for c in FORMAT])
def test_parses_the_display_form_back_to_the_id(case: FormatCase) -> None:
    assert format_osis(parse_reference(case["display"])) == case["osis"]


@pytest.mark.parametrize("case", PARSE, ids=[repr(c["input"]) for c in PARSE])
def test_parses_references(case: ParseCase) -> None:
    assert format_osis(parse_reference(case["input"])) == case["osis"]


@pytest.mark.parametrize(
    "case", INVALID_REFERENCE, ids=[repr(c["input"]) for c in INVALID_REFERENCE]
)
def test_rejects_invalid_references(case: InvalidCase) -> None:
    with pytest.raises(RefError) as exc:
        parse_reference(case["input"])
    assert exc.value.code == case["error"]


@pytest.mark.parametrize("case", INVALID_OSIS, ids=[repr(c["input"]) for c in INVALID_OSIS])
def test_rejects_invalid_ids(case: InvalidCase) -> None:
    with pytest.raises(RefError) as exc:
        parse_osis(case["input"])
    assert exc.value.code == case["error"]


@pytest.mark.parametrize("case", CONTAINS, ids=[f"{c['outer']} > {c['inner']}" for c in CONTAINS])
def test_contains(case: ContainsCase) -> None:
    assert contains(parse_osis(case["outer"]), parse_osis(case["inner"])) is case["expected"]
