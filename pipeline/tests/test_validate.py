"""lamp validate: every Holy Algorithm reference resolves in all three translations, or is
listed in the report and the run fails."""

from dataclasses import replace
from pathlib import Path

from lamp.holy_algorithm import TopicRow, VerseMeaningRow, VerseRef
from lamp.sources import HOLY_ALGORITHM
from lamp.validate import Report, Unresolved, validate, write_outputs
from tests.validation_fixtures import real_indexes, real_tables

URL = "https://holyalgorithm.app/x"


def meaning(reference: str) -> VerseMeaningRow:
    return VerseMeaningRow(reference=reference, meaning="m", takeaway="t", url=URL)


def test_every_real_reference_resolves() -> None:
    report, data = validate(HOLY_ALGORITHM, real_tables(), real_indexes())

    assert report == Report(
        ok=True,
        checked={"topics": 115, "topic_verses": 510, "verse_meanings": 100, "devotionals": 30},
        unresolved=[],
    )
    assert data is not None
    # Every row comes through: none is dropped on the way to the output.
    assert sum(len(t.verses) for t in data.topics) == 510
    assert len(data.verse_meanings) == 100
    assert [d.day for d in data.devotionals] == list(range(1, 31))


def test_every_topic_verse_row_resolves_or_is_reported() -> None:
    tables = real_tables()
    first = tables.topic_verses[0].model_copy(update={"reference": "Psalm 23:7"})
    bad = [first, *tables.topic_verses[1:]]
    report, data = validate(HOLY_ALGORITHM, replace(tables, topic_verses=bad), real_indexes())

    assert data is None
    reported = {u.row for u in report.unresolved if u.table == "topic_verses"}
    assert reported == {1}
    assert report.checked["topic_verses"] == len(tables.topic_verses)


def test_ranges_keep_their_start_and_end_so_a_verse_joins_to_them() -> None:
    _, data = validate(HOLY_ALGORITHM, real_tables(), real_indexes())
    assert data is not None
    refs = {v.ref.reference: v.ref for t in data.topics for v in t.verses}
    assert refs["Proverbs 3:5-6"] == VerseRef(
        reference="Proverbs 3:5-6", osis="PRO.3.5-PRO.3.6", start="PRO.3.5", end="PRO.3.6"
    )


def test_topic_answers_carry_their_citations_once_each_in_order() -> None:
    _, data = validate(HOLY_ALGORITHM, real_tables(), real_indexes())
    assert data is not None
    forgiveness = next(t for t in data.topics if t.topic == "Forgiveness")
    assert [c.osis for c in forgiveness.citations] == [
        "1JN.1.9",
        "PSA.103.12",
        "EPH.4.32",
        "COL.3.13",
        "MAT.6.14-MAT.6.15",
    ]


def test_the_data_carries_the_attribution() -> None:
    _, data = validate(HOLY_ALGORITHM, real_tables(), real_indexes())
    assert data is not None
    assert data.attribution.license == "CC BY 4.0"
    assert data.attribution.doi == "10.5281/zenodo.25138091"
    assert data.attribution.credit == "Topic data: Holy Algorithm (holyalgorithm.app), CC BY 4.0"
    assert [f.name for f in data.attribution.files] == [
        "topics.csv",
        "topic_verses.csv",
        "verse_meanings.csv",
        "devotionals.csv",
    ]


def test_each_kind_of_unresolved_reference_is_reported() -> None:
    rows = [
        "Phillipians 4:6",  # a typo in the book
        "John 3:0",  # verse 0 is never widened to the chapter
        "Psalm 23",  # a chapter, not a verse
        "Psalm 23:7",  # past the end of the chapter, in every translation
        "Acts 8:37",  # omitted in BSB and WEB
        "John 3:16",  # fine
    ]
    tables = replace(real_tables(), verse_meanings=[meaning(r) for r in rows])
    report, data = validate(HOLY_ALGORITHM, tables, real_indexes())

    assert not report.ok
    assert data is None
    assert report.unresolved == [
        Unresolved(
            table="verse_meanings",
            row=1,
            field="reference",
            reference=rows[0],
            reason="unknown_book",
        ),
        Unresolved(
            table="verse_meanings",
            row=2,
            field="reference",
            reference=rows[1],
            reason="verse_out_of_range",
        ),
        Unresolved(
            table="verse_meanings",
            row=3,
            field="reference",
            reference=rows[2],
            reason="not_a_verse",
        ),
        *(
            Unresolved(
                table="verse_meanings",
                row=4,
                field="reference",
                reference=rows[3],
                reason="missing_verse",
                translation=t,
                osis="PSA.23.7",
            )
            for t in ("BSB", "KJV", "WEB")
        ),
        *(
            Unresolved(
                table="verse_meanings",
                row=5,
                field="reference",
                reference=rows[4],
                reason="omitted_verse",
                translation=t,
                osis="ACT.8.37",
            )
            for t in ("BSB", "WEB")
        ),
    ]


def test_a_citation_the_answer_pattern_misses_is_reported() -> None:
    tables = real_tables()
    first = tables.topics[0]
    edited = TopicRow(**{**first.model_dump(), "answer": first.answer + " See Phillipians 4:6."})
    report, _ = validate(
        HOLY_ALGORITHM, replace(tables, topics=[edited, *tables.topics[1:]]), real_indexes()
    )
    assert report.unresolved == [
        Unresolved(
            table="topics", row=1, field="answer", reference="4:6", reason="unrecognized_citation"
        )
    ]


def test_write_outputs_is_byte_reproducible(tmp_path: Path) -> None:
    report, data = validate(HOLY_ALGORITHM, real_tables(), real_indexes())
    write_outputs(report, data, tmp_path / "a")
    write_outputs(report, data, tmp_path / "b")
    for name in ("report.json", "holy_algorithm.json"):
        assert (tmp_path / "a" / name).read_bytes() == (tmp_path / "b" / name).read_bytes()


def test_write_outputs_removes_stale_data_when_validation_fails(tmp_path: Path) -> None:
    good_report, data = validate(HOLY_ALGORITHM, real_tables(), real_indexes())
    write_outputs(good_report, data, tmp_path)
    bad_tables = replace(real_tables(), verse_meanings=[meaning("Psalm 23:7")])
    bad_report, none = validate(HOLY_ALGORITHM, bad_tables, real_indexes())

    write_outputs(bad_report, none, tmp_path)

    assert not (tmp_path / "holy_algorithm.json").exists()
    assert Report.model_validate_json((tmp_path / "report.json").read_bytes()) == bad_report
