"""`lamp draft` with a fake model: candidates, checks, retries and the `drafts` rows.

The pure parts run anywhere; the rest needs TEST_DATABASE_URL (tests/postgres_fixtures.py).
The candidates are references into the sample chapters (Psalm 3, Acts 8, Philippians 4),
whose text is pipeline output. No test calls OpenAI.
"""

import json
from collections.abc import Callable, Iterator
from datetime import UTC, datetime
from typing import Any

import psycopg
import pytest
from pydantic import BaseModel

import lamp.draft.run as draft_run
from lamp.credits import credit_rows
from lamp.draft.candidates import devotionals_for_month, moment_candidates, votd_candidates
from lamp.draft.errors import DraftError
from lamp.draft.model import (
    ContextPick,
    DayPick,
    MomentPicks,
    MonthPicks,
    NotePick,
    Out,
    Pick,
    Usage,
    usage_from_response_usage,
)
from lamp.draft.run import draft_context, draft_moments, draft_notes, draft_votd, month_dates
from lamp.draft.store import DraftRow, bsb_passages, replace_drafts
from lamp.holy_algorithm import (
    Attribution,
    Devotional,
    HolyAlgorithmData,
    Topic,
    TopicVerse,
    VerseMeaning,
    VerseRef,
)
from lamp.load import load
from lamp.moments import Moment
from lamp.refs import format_reference, parse_osis
from lamp.rows import bible_rows
from lamp.sources import HOLY_ALGORITHM
from tests.bible_fixtures import sample_texts
from tests.postgres_fixtures import URL, fresh_schema, needs_postgres

NOW = datetime(2026, 12, 15, 12, 0, tzinfo=UTC)


def ref(osis: str) -> VerseRef:
    parsed = parse_osis(osis)
    start = f"{parsed.book}.{parsed.start.chapter}.{parsed.start.verse}"
    end = f"{parsed.book}.{parsed.end.chapter}.{parsed.end.verse}"
    return VerseRef(reference=format_reference(parsed), osis=osis, start=start, end=end)


def topic(name: str, osis_ids: list[str]) -> Topic:
    verses = [TopicVerse(position=i, ref=ref(o)) for i, o in enumerate(osis_ids, start=1)]
    return Topic(topic=name, question="q", answer="a", citations=[], url="u", verses=verses)


PHP = [f"PHP.4.{v}" for v in range(1, 24)]
PSA = [f"PSA.3.{v}" for v in range(3, 9)]
# Anxiety leads with a two-verse range, a six-verse range (too long) and Acts 8:37 (omitted
# in BSB); Peace repeats PSA.3.3, which keeps its first source.
ANXIETY = ["PHP.4.6-PHP.4.7", "PHP.4.4-PHP.4.9", "ACT.8.37", *PSA, *PHP[:5]]
PEACE = ["PSA.3.3", *PHP[9:]]

DATA = HolyAlgorithmData(
    attribution=Attribution.of(HOLY_ALGORITHM),
    topics=[
        topic("Anxiety", ANXIETY),
        topic("Peace", PEACE),
        topic("Extra", [f"PHP.4.{v}" for v in range(1, 24)]),
    ],
    verse_meanings=[
        VerseMeaning(ref=ref(f"ACT.8.{v}"), meaning="m", takeaway="t", url="u")
        for v in range(31, 41)
    ],
    devotionals=[
        Devotional(
            day=d, title="t", ref=ref(f"ACT.8.{d}"), meaning="m", question="q", prayer="p", url="u"
        )
        for d in range(1, 31)
    ],
)
ANXIOUS = Moment("anxious", "Anxious", ("Anxiety", "Peace"))
LONELY = Moment("lonely", "Lonely", ("Peace",))

Answer = Callable[[dict[str, Any]], BaseModel]


class FakeModel:
    """Answers from a function of the request, and keeps every request."""

    name = "fake-model"

    def __init__(self, answer: Answer) -> None:
        self.answer = answer
        self.requests: list[dict[str, Any]] = []

    def parse(self, instructions: str, input: str, output: type[Out]) -> tuple[Out, Usage]:
        assert instructions.strip()
        request = json.loads(input)
        self.requests.append(request)
        result = self.answer(request)
        assert isinstance(result, output)
        return result, Usage(1_000, 200, 0, 300, 100)


class RefusingModel:
    name = "refusing-model"

    def parse(self, instructions: str, input: str, output: type[Out]) -> tuple[Out, Usage]:
        usage = Usage(1_000, 200, 0, 300, 100)
        raise DraftError("the model returned no structured output (a refusal?)", usage)


def first_candidates(request: dict[str, Any]) -> MomentPicks:
    picks = request["candidates"][: request["count"]]
    return MomentPicks(verses=[Pick(osis=c["osis"], rationale="fits") for c in picks])


def fill_dates(request: dict[str, Any]) -> MonthPicks:
    must = request["must_include"]
    others = [c["osis"] for c in request["candidates"] if c["osis"] not in must]
    chosen = [*must, *others][: len(request["dates"])]
    return MonthPicks(
        days=[
            DayPick(date=d, osis=o, rationale="fits")
            for d, o in zip(request["dates"], chosen, strict=True)
        ]
    )


# --- Pure ----------------------------------------------------------------------------------


def test_moment_candidates_keep_topic_order_and_the_first_source() -> None:
    found = moment_candidates(DATA, ANXIOUS)
    assert [c.osis for c in found][:4] == [
        "PHP.4.6-PHP.4.7",
        "PHP.4.4-PHP.4.9",
        "ACT.8.37",
        "PSA.3.3",
    ]
    assert len({c.osis for c in found}) == len(found)
    assert next(c for c in found if c.osis == "PSA.3.3").source == "Anxiety"
    assert next(c for c in found if c.osis == "PHP.4.23").source == "Peace"


def test_votd_candidates_lead_with_the_devotionals() -> None:
    found = votd_candidates(DATA)
    assert [c.source for c in found[:30]] == ["devotional"] * 30
    assert found[-1].source == "verse_meaning"


def test_devotionals_spread_over_the_months() -> None:
    assert devotionals_for_month(DATA, 1) == ["ACT.8.1", "ACT.8.13", "ACT.8.25"]
    assert devotionals_for_month(DATA, 12) == ["ACT.8.12", "ACT.8.24"]
    assert sum(len(devotionals_for_month(DATA, m)) for m in range(1, 13)) == 30


def test_a_missing_moment_topic_is_loud() -> None:
    missing = Moment("grieving", "Grieving", ("Missing Topic",))
    with pytest.raises(DraftError, match=r"missing topic Missing Topic"):
        moment_candidates(DATA, missing)


def test_month_dates_are_a_common_year() -> None:
    assert month_dates(2)[-1] == "02-28"
    assert sum(len(month_dates(m)) for m in range(1, 13)) == 365


def test_usage_cost_prices_cached_and_output_tokens() -> None:
    # 800 ordinary in at $2, 200 cached at $0.10, 300 out (with reasoning) at $10, per 1M.
    assert Usage(1_000, 200, 0, 300, 100).cost_usd == pytest.approx(
        (800 * 2 + 200 * 0.1 + 300 * 10) / 1_000_000
    )


def test_usage_is_recovered_from_a_raw_sdk_response() -> None:
    usage = usage_from_response_usage(
        {
            "input_tokens": 1_000,
            "input_tokens_details": {"cached_tokens": 200, "cache_write_tokens": 0},
            "output_tokens": 300,
            "output_tokens_details": {"reasoning_tokens": 100},
        }
    )
    assert usage.cached_tokens == 200
    assert usage.output_tokens == 300
    assert usage.reasoning_tokens == 100


# --- Postgres -------------------------------------------------------------------------------


@pytest.fixture
def conn() -> Iterator[psycopg.Connection]:
    if not URL:
        pytest.skip("TEST_DATABASE_URL isn't set")
    with psycopg.connect(URL, autocommit=True) as conn:
        fresh_schema(conn)
        with conn.transaction():
            load(conn, bible_rows(sample_texts()), credit_rows([HOLY_ALGORITHM]))
        yield conn


def rows(conn: psycopg.Connection, kind: str, group: str) -> list[tuple[Any, ...]]:
    return conn.execute(
        "SELECT position, osis, source, status, model, prompt_version, run_id FROM drafts "
        "WHERE kind = %s AND group_key = %s ORDER BY status, position",
        (kind, group),
    ).fetchall()


@needs_postgres
def test_moments_are_drafted_in_feed_order(conn: psycopg.Connection) -> None:
    model = FakeModel(first_candidates)
    report = draft_moments(conn, model, DATA, [ANXIOUS], run_id="run-1", now=NOW)

    assert report.ok and report.written == {"anxious": 12}
    assert report.cost_usd > 0
    request = model.requests[0]
    offered = [c["osis"] for c in request["candidates"]]
    # Too long and omitted verses are never offered.
    assert "PHP.4.4-PHP.4.9" not in offered and "ACT.8.37" not in offered
    assert request["moment"] == "Anxious" and request["count"] == 12
    found = rows(conn, "moment_verse", "anxious")
    assert [r[0] for r in found] == list(range(1, 13))
    assert [r[1] for r in found] == offered[:12]
    assert {r[3:] for r in found} == {("draft", "fake-model", "moment_list.v1", "run-1")}
    assert found[0][2] == "Anxiety"


@needs_postgres
def test_notes_and_context_are_drafted_only_for_approved_verses(
    conn: psycopg.Connection,
) -> None:
    draft_moments(conn, FakeModel(first_candidates), DATA, [ANXIOUS], run_id="run-1", now=NOW)
    approved = conn.execute(
        "SELECT id, osis FROM drafts "
        "WHERE kind = 'moment_verse' AND group_key = 'anxious' "
        "ORDER BY position LIMIT 1"
    ).fetchone()
    assert approved is not None
    approved_id, approved_osis = approved
    conn.execute(
        "UPDATE drafts SET status = 'approved', reviewed_at = now() WHERE id = %s",
        (approved_id,),
    )

    note_model = FakeModel(
        lambda request: NotePick(
            osis=request["osis"],
            note="😀" * 250,
            rationale="Helpful for a new reader.",
        )
    )
    note_report = draft_notes(conn, note_model, run_id="run-note", now=NOW)
    assert note_report.written == {approved_osis: 1}

    context_model = FakeModel(
        lambda request: ContextPick(
            osis=request["osis"],
            about="😀" * 1000,
            did_you_know="😀" * 1000,
            related_verses=[approved_osis],
            rationale="Grounded in the approved verse.",
        )
    )
    context_report = draft_context(conn, context_model, run_id="run-context", now=NOW)
    assert context_report.written == {approved_osis: 1}

    note_payload = conn.execute(
        "SELECT payload FROM drafts WHERE kind = 'note' AND osis = %s",
        (approved_osis,),
    ).fetchone()
    context_payload = conn.execute(
        "SELECT payload FROM drafts WHERE kind = 'context' AND osis = %s",
        (approved_osis,),
    ).fetchone()
    assert note_payload == ({"note": "😀" * 250},)
    assert context_payload == (
        {
            "about": "😀" * 1000,
            "didYouKnow": "😀" * 1000,
            "relatedVerses": [approved_osis],
        },
    )


@needs_postgres
def test_notes_and_context_reject_text_over_the_pack_limits(
    conn: psycopg.Connection,
) -> None:
    draft_moments(conn, FakeModel(first_candidates), DATA, [ANXIOUS], run_id="run-1", now=NOW)
    approved = conn.execute(
        "SELECT id, osis FROM drafts "
        "WHERE kind = 'moment_verse' AND group_key = 'anxious' "
        "ORDER BY position LIMIT 1"
    ).fetchone()
    assert approved is not None
    approved_id, approved_osis = approved
    conn.execute(
        "UPDATE drafts SET status = 'approved', reviewed_at = now() WHERE id = %s",
        (approved_id,),
    )

    note_model = FakeModel(
        lambda request: NotePick(
            osis=request["osis"],
            note="😀" * 251,
            rationale="Helpful for a new reader.",
        )
    )
    note_report = draft_notes(conn, note_model, run_id="run-note", now=NOW)
    assert note_report.written == {}
    assert note_report.failed[approved_osis] == ["note exceeds 500 UTF-16 code units"]

    context_model = FakeModel(
        lambda request: ContextPick(
            osis=request["osis"],
            about="😀" * 1001,
            did_you_know="😀" * 1001,
            related_verses=[approved_osis],
            rationale="Grounded in the approved verse.",
        )
    )
    context_report = draft_context(conn, context_model, run_id="run-context", now=NOW)
    assert context_report.written == {}
    assert context_report.failed[approved_osis] == [
        "about exceeds 2000 UTF-16 code units",
        "did_you_know exceeds 2000 UTF-16 code units",
    ]


@needs_postgres
def test_candidate_text_is_the_bsb_text_from_postgres(conn: psycopg.Connection) -> None:
    model = FakeModel(first_candidates)
    draft_moments(conn, model, DATA, [ANXIOUS], run_id="run-1", now=NOW)
    sent = {c["osis"]: c["text"] for c in model.requests[0]["candidates"]}
    stored = [
        text
        for (text,) in conn.execute(
            "SELECT text FROM verses WHERE translation_id = 'BSB' AND osis IN "
            "('PHP.4.6', 'PHP.4.7') ORDER BY verse"
        )
    ]
    assert sent["PHP.4.6-PHP.4.7"] == " ".join(stored)


@needs_postgres
def test_bsb_passages_require_every_verse_in_the_span(conn: psycopg.Connection) -> None:
    found = bsb_passages(conn, ["ACT.8.36-ACT.8.37", "PHP.4.6-PHP.4.7"])
    assert "ACT.8.36-ACT.8.37" not in found
    assert "PHP.4.6-PHP.4.7" in found
    assert "PSA.1.6-PSA.3.1" not in bsb_passages(conn, ["PSA.1.6-PSA.3.1"])


@needs_postgres
def test_an_invalid_answer_is_retried_with_its_problems(conn: psycopg.Connection) -> None:
    def answer(request: dict[str, Any]) -> MomentPicks:
        if "previous_problems" in request:
            return first_candidates(request)
        picks = first_candidates(request)
        picks.verses[0] = Pick(osis="JHN.3.16", rationale="invented")
        return picks

    model = FakeModel(answer)
    report = draft_moments(conn, model, DATA, [ANXIOUS], run_id="run-1", now=NOW)

    assert report.ok and [c.attempt for c in report.calls] == [1, 2]
    assert model.requests[1]["previous_problems"] == ["JHN.3.16 isn't one of the candidates"]
    assert len(rows(conn, "moment_verse", "anxious")) == 12


@needs_postgres
def test_a_bsb_lookup_failure_fails_one_moment_and_continues(
    conn: psycopg.Connection,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fail_lookup(
        _conn: psycopg.Connection,
        _osis: list[str],
    ) -> dict[str, Any]:
        raise psycopg.OperationalError("BSB unavailable")

    monkeypatch.setattr(draft_run, "bsb_passages", fail_lookup)
    report = draft_moments(
        conn,
        FakeModel(first_candidates),
        DATA,
        [ANXIOUS, LONELY],
        run_id="r",
        now=NOW,
    )

    assert not report.ok
    assert report.failed["anxious"] == ["BSB passage lookup failed: BSB unavailable"]
    assert report.failed["lonely"] == ["BSB passage lookup failed: BSB unavailable"]


@needs_postgres
def test_a_failing_group_writes_nothing_and_the_others_go_on(conn: psycopg.Connection) -> None:
    def answer(request: dict[str, Any]) -> MomentPicks:
        picks = first_candidates(request)
        if request["moment"] == "Anxious":
            picks.verses[1] = picks.verses[0]
        return picks

    report = draft_moments(conn, FakeModel(answer), DATA, [ANXIOUS, LONELY], run_id="r", now=NOW)

    assert not report.ok
    assert report.failed["anxious"][0].endswith("is chosen more than once")
    assert rows(conn, "moment_verse", "anxious") == []
    assert len(rows(conn, "moment_verse", "lonely")) == 12


@needs_postgres
def test_a_model_refusal_fails_the_group_and_the_others_go_on(
    conn: psycopg.Connection,
) -> None:
    report = draft_moments(
        conn,
        RefusingModel(),
        DATA,
        [ANXIOUS, LONELY],
        run_id="r",
        now=NOW,
    )

    assert not report.ok
    assert report.failed["anxious"] == ["the model returned no structured output (a refusal?)"]
    assert report.failed["lonely"] == ["the model returned no structured output (a refusal?)"]
    assert len(report.calls) == 2
    assert report.cost_usd > 0
    assert rows(conn, "moment_verse", "anxious") == []
    assert rows(conn, "moment_verse", "lonely") == []


@needs_postgres
def test_a_redraft_keeps_approved_and_rejected_rows(conn: psycopg.Connection) -> None:
    draft_moments(conn, FakeModel(first_candidates), DATA, [ANXIOUS], run_id="run-1", now=NOW)
    first = [r[1] for r in rows(conn, "moment_verse", "anxious")]
    conn.execute(
        "UPDATE drafts SET status = 'approved', reviewed_at = now() WHERE position IN (1, 5)"
    )
    conn.execute("UPDATE drafts SET status = 'rejected', reviewed_at = now() WHERE position = 2")

    model = FakeModel(first_candidates)
    report = draft_moments(conn, model, DATA, [ANXIOUS], run_id="run-2", now=NOW)

    assert report.written == {"anxious": 10}
    request = model.requests[0]
    assert request["count"] == 10
    assert [c["osis"] for c in request["already_chosen"]] == [first[0], first[4]]
    offered = {c["osis"] for c in request["candidates"]}
    assert offered.isdisjoint({first[0], first[1], first[4]})
    found = rows(conn, "moment_verse", "anxious")
    approved = [(r[0], r[1]) for r in found if r[3] == "approved"]
    assert approved == [(1, first[0]), (5, first[4])]
    assert [r[1] for r in found if r[3] == "rejected"] == [first[1]]
    drafted = [r for r in found if r[3] == "draft"]
    assert sorted(r[0] for r in drafted) == [2, 3, 4, *range(6, 13)]
    assert {r[6] for r in drafted} == {"run-2"}


@needs_postgres
def test_replace_drafts_refuses_a_reference_rejected_during_drafting(
    conn: psycopg.Connection,
) -> None:
    draft_moments(conn, FakeModel(first_candidates), DATA, [ANXIOUS], run_id="run-1", now=NOW)
    first = rows(conn, "moment_verse", "anxious")[0][1]
    conn.execute(
        "UPDATE drafts SET status = 'rejected', reviewed_at = now() "
        "WHERE kind = 'moment_verse' AND osis = %s",
        (first,),
    )
    replacement = DraftRow(
        kind="moment_verse",
        group_key="anxious",
        item_key=first,
        position=1,
        osis=first,
        source="Anxiety",
        rationale="replacement",
        model="fake-model",
        prompt_version="moment_list.v1",
        run_id="run-2",
    )
    with pytest.raises(DraftError, match="rejected references cannot be drafted"):
        replace_drafts(conn, "moment_verse", "anxious", [replacement], NOW)


@needs_postgres
def test_replace_drafts_allows_a_rejection_in_a_different_group(
    conn: psycopg.Connection,
) -> None:
    conn.execute(
        "INSERT INTO drafts "
        "(kind, group_key, item_key, position, osis, source, rationale, status, "
        "model, prompt_version, run_id, reviewed_at) "
        "VALUES ('moment_verse', 'anxious', 'PHP.4.6-PHP.4.7', 1, "
        "'PHP.4.6-PHP.4.7', 'Anxiety', 'no', 'rejected', "
        "'fixture', 'fixture', 'fixture', now())"
    )
    replacement = DraftRow(
        kind="moment_verse",
        group_key="lonely",
        item_key="PHP.4.6-PHP.4.7",
        position=1,
        osis="PHP.4.6-PHP.4.7",
        source="Peace",
        rationale="replacement",
        model="fake-model",
        prompt_version="moment_list.v1",
        run_id="run-2",
    )
    replace_drafts(conn, "moment_verse", "lonely", [replacement], NOW)
    assert rows(conn, "moment_verse", "lonely")[0][1] == "PHP.4.6-PHP.4.7"


@needs_postgres
def test_a_fully_approved_moment_is_skipped(conn: psycopg.Connection) -> None:
    draft_moments(conn, FakeModel(first_candidates), DATA, [ANXIOUS], run_id="run-1", now=NOW)
    conn.execute("UPDATE drafts SET status = 'approved', reviewed_at = now()")
    model = FakeModel(first_candidates)
    report = draft_moments(conn, model, DATA, [ANXIOUS], run_id="run-2", now=NOW)
    assert report.skipped == ["anxious"] and model.requests == []


@needs_postgres
def test_the_verse_of_the_day_fills_each_date_once(conn: psycopg.Connection) -> None:
    model = FakeModel(fill_dates)
    report = draft_votd(conn, model, DATA, [1], run_id="run-1", now=NOW)

    assert report.ok and report.written == {"01": 31}
    january = model.requests[0]
    assert january["must_include"] == ["ACT.8.1", "ACT.8.13", "ACT.8.25"]
    assert january["dates"] == month_dates(1)
    days = conn.execute(
        "SELECT item_key, position FROM drafts WHERE kind = 'votd' ORDER BY item_key"
    ).fetchall()
    assert [d[0] for d in days] == month_dates(1)
    assert all(int(key[3:]) == position for key, position in days)


@needs_postgres
def test_a_rejected_assigned_devotional_is_replaced_not_failed(
    conn: psycopg.Connection,
) -> None:
    conn.execute(
        "INSERT INTO drafts "
        "(kind, group_key, item_key, position, osis, source, rationale, status, "
        "model, prompt_version, run_id, reviewed_at) "
        "VALUES ('votd', '01', '01-01', 1, 'ACT.8.1', 'devotional', 'no', "
        "'rejected', 'fixture', 'fixture', 'fixture', now())"
    )
    model = FakeModel(fill_dates)
    report = draft_votd(conn, model, DATA, [1], run_id="run-1", now=NOW)

    assert report.ok
    assert "ACT.8.1" not in {c["osis"] for c in model.requests[0]["candidates"]}


@needs_postgres
def test_assigned_devotionals_are_reserved_for_their_month(
    conn: psycopg.Connection,
) -> None:
    model = FakeModel(fill_dates)
    report = draft_votd(conn, model, DATA, [1], run_id="run-1", now=NOW)

    assert report.ok
    candidates = {c["osis"] for c in model.requests[0]["candidates"]}
    february = set(devotionals_for_month(DATA, 2))
    assert candidates.isdisjoint(february)


@needs_postgres
def test_a_missing_devotional_fails_the_month(conn: psycopg.Connection) -> None:
    def answer(request: dict[str, Any]) -> MonthPicks:
        request = {**request, "must_include": []}
        picks = fill_dates(request)
        must = set(devotionals_for_month(DATA, 1))
        others = [c["osis"] for c in request["candidates"] if c["osis"] not in must]
        return MonthPicks(
            days=[
                DayPick(date=d.date, osis=o, rationale="x")
                for d, o in zip(picks.days, others[: len(picks.days)], strict=True)
            ]
        )

    report = draft_votd(conn, FakeModel(answer), DATA, [1], run_id="run-1", now=NOW)

    assert report.failed["01"] == [
        "ACT.8.1 (must_include) isn't used",
        "ACT.8.13 (must_include) isn't used",
        "ACT.8.25 (must_include) isn't used",
    ]
    assert rows(conn, "votd", "01") == []


@needs_postgres
def test_an_unavailable_assigned_devotional_fails_before_model_calls(
    conn: psycopg.Connection,
) -> None:
    unavailable = DATA.model_copy(
        update={
            "devotionals": [
                Devotional(
                    day=1,
                    title="t",
                    ref=ref("ACT.8.37"),
                    meaning="m",
                    question="q",
                    prayer="p",
                    url="u",
                ),
                *DATA.devotionals[1:],
            ]
        }
    )
    model = FakeModel(fill_dates)
    report = draft_votd(conn, model, unavailable, [1], run_id="run-1", now=NOW)

    assert not report.ok
    assert report.failed["01"] == [
        "ACT.8.37 (assigned devotional) is unavailable in the BSB passage index"
    ]
    assert model.requests == []


@needs_postgres
def test_a_changed_drafts_table_stops_the_run(conn: psycopg.Connection) -> None:
    conn.execute("ALTER TABLE drafts DROP COLUMN rationale")
    with pytest.raises(DraftError, match=r"update lamp/draft/store\.py"):
        draft_moments(conn, FakeModel(first_candidates), DATA, [ANXIOUS], run_id="r", now=NOW)
