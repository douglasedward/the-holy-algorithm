"""Draft the moment lists and the verse of the day, one group at a time.

A group is a moment, or a month of the verse of the day. Each group is one model call
(plus one retry that is told what was wrong), checked against its candidates, and written
in its own transaction: a group that fails writes nothing and the others go on. Approved
and rejected rows are kept; a rejected reference is never offered again for its group.
"""

import calendar
import json
from collections.abc import Callable, Sequence
from datetime import datetime
from functools import partial
from pathlib import Path
from typing import Any

import psycopg
from pydantic import BaseModel, ConfigDict

from lamp.draft import config
from lamp.draft.candidates import (
    Candidate,
    devotionals_for_month,
    moment_candidates,
    votd_candidates,
)
from lamp.draft.errors import DraftError
from lamp.draft.model import (
    ContextPick,
    DraftModel,
    MomentPicks,
    MonthPicks,
    NotePick,
    Out,
    Usage,
)
from lamp.draft.prompts import (
    CONTEXT_VERSE,
    MOMENT_LIST,
    NOTES_VERSE,
    VOTD_MONTH,
    read_prompt,
)
from lamp.draft.store import (
    CONTEXT,
    MOMENT_VERSE,
    NOTE,
    VOTD,
    DraftRow,
    Passage,
    bsb_passages,
    check_drafts_schema,
    existing_rows,
    replace_drafts,
)
from lamp.holy_algorithm import HolyAlgorithmData
from lamp.moments import MOMENT_LIST_SIZE, Moment
from lamp.refs import format_reference, parse_osis

# Any common year: the verse of the day has 365 entries, and Feb 29 reuses Feb 28.
_COMMON_YEAR = 2025


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Call(_Model):
    group: str
    prompt_version: str
    attempt: int
    input_tokens: int
    cached_tokens: int
    output_tokens: int
    reasoning_tokens: int
    cost_usd: float
    problems: list[str]


class DraftReport(_Model):
    """What a run did, written to out/draft-report.json. No verse text."""

    run_id: str
    kind: str
    model: str
    reasoning_effort: str
    calls: list[Call] = []
    written: dict[str, int] = {}
    skipped: list[str] = []
    failed: dict[str, list[str]] = {}
    excluded: dict[str, list[str]] = {}

    @property
    def cost_usd(self) -> float:
        return sum(c.cost_usd for c in self.calls)

    @property
    def ok(self) -> bool:
        return not self.failed


class _GroupFailed(Exception):
    def __init__(self, problems: list[str]) -> None:
        super().__init__("; ".join(problems))
        self.problems = problems


def _pack_text_length(value: str) -> int:
    return len(value.encode("utf-16-le", errors="surrogatepass")) // 2


def _ask(
    model: DraftModel,
    prompt_version: str,
    payload: dict[str, Any],
    output: type[Out],
    check: Callable[[Out], list[str]],
    group: str,
    report: DraftReport,
) -> Out:
    instructions = read_prompt(prompt_version)
    problems: list[str] = []
    for attempt in range(1, config.ATTEMPTS + 1):
        request = {**payload, "previous_problems": problems} if problems else payload
        try:
            parsed, usage = model.parse(
                instructions, json.dumps(request, ensure_ascii=False), output
            )
        except DraftError as error:
            if isinstance(error.usage, Usage):
                usage = error.usage
                report.calls.append(
                    Call(
                        group=group,
                        prompt_version=prompt_version,
                        attempt=attempt,
                        input_tokens=usage.input_tokens,
                        cached_tokens=usage.cached_tokens,
                        output_tokens=usage.output_tokens,
                        reasoning_tokens=usage.reasoning_tokens,
                        cost_usd=round(usage.cost_usd, 6),
                        problems=[str(error)],
                    )
                )
            raise _GroupFailed([str(error)]) from error
        problems = check(parsed)
        report.calls.append(
            Call(
                group=group,
                prompt_version=prompt_version,
                attempt=attempt,
                input_tokens=usage.input_tokens,
                cached_tokens=usage.cached_tokens,
                output_tokens=usage.output_tokens,
                reasoning_tokens=usage.reasoning_tokens,
                cost_usd=round(usage.cost_usd, 6),
                problems=problems,
            )
        )
        if not problems:
            return parsed
    raise _GroupFailed(problems)


def _usable(
    candidates: list[Candidate],
    passages: dict[str, Passage],
    report: DraftReport,
    group: str,
) -> list[Candidate]:
    usable = []
    excluded = []
    for candidate in candidates:
        if candidate.osis not in passages:
            excluded.append(f"{candidate.osis}: missing BSB passage")
        elif passages[candidate.osis].verses > config.MAX_VERSES:
            excluded.append(f"{candidate.osis}: exceeds {config.MAX_VERSES} verses")
        else:
            usable.append(candidate)
    if excluded:
        report.excluded.setdefault(group, []).extend(excluded)
    return usable


def _candidate_json(c: Candidate, passages: dict[str, Passage]) -> dict[str, str]:
    return {
        "osis": c.osis,
        "reference": c.reference,
        "source": c.source,
        "text": passages[c.osis].text,
    }


def _picks_problems(chosen: Sequence[str], allowed: frozenset[str], count: int) -> list[str]:
    problems = [f"{osis} isn't one of the candidates" for osis in chosen if osis not in allowed]
    repeats = sorted({osis for osis in chosen if chosen.count(osis) > 1})
    problems += [f"{osis} is chosen more than once" for osis in repeats]
    if len(chosen) != count:
        problems.append(f"chose {len(chosen)} verses, expected {count}")
    return problems


def _check_moment(picks: MomentPicks, *, allowed: frozenset[str], count: int) -> list[str]:
    problems = _picks_problems([p.osis for p in picks.verses], allowed, count)
    if any(not p.rationale.strip() for p in picks.verses):
        problems.append("every verse needs a rationale")
    return problems


def _check_month(
    picks: MonthPicks, *, allowed: frozenset[str], dates: list[str], must: list[str]
) -> list[str]:
    chosen = [d.osis for d in picks.days]
    problems = _picks_problems(chosen, allowed, len(dates))
    if sorted(d.date for d in picks.days) != dates:
        problems.append(f"the dates must be exactly {dates[0]} to {dates[-1]}, each once")
    problems += [f"{o} (must_include) isn't used" for o in must if o not in chosen]
    if any(not d.rationale.strip() for d in picks.days):
        problems.append("every date needs a rationale")
    return problems


def draft_moments(
    conn: psycopg.Connection,
    model: DraftModel,
    data: HolyAlgorithmData,
    moments: Sequence[Moment],
    *,
    run_id: str,
    now: datetime,
) -> DraftReport:
    check_drafts_schema(conn)
    report = DraftReport(
        run_id=run_id, kind="moments", model=model.name, reasoning_effort=config.REASONING_EFFORT
    )
    existing = existing_rows(conn, MOMENT_VERSE)
    for moment in moments:
        rows = existing.get(moment.id, [])
        approved = [r for r in rows if r.status == "approved"]
        rejected = {r.osis for r in rows if r.status == "rejected"}
        need = MOMENT_LIST_SIZE - len(approved)
        if need == 0:
            report.skipped.append(moment.id)
            continue
        taken = rejected | {r.osis for r in approved}
        try:
            candidates = [c for c in moment_candidates(data, moment) if c.osis not in taken]
        except DraftError as error:
            report.failed[moment.id] = [str(error)]
            continue
        try:
            passages = bsb_passages(conn, [c.osis for c in candidates])
        except psycopg.Error as error:
            report.failed[moment.id] = [f"BSB passage lookup failed: {error}"]
            continue
        candidates = _usable(candidates, passages, report, moment.id)
        by_osis = {c.osis: c for c in candidates}
        if len(candidates) < need:
            report.failed[moment.id] = [f"{len(candidates)} candidates left for {need} places"]
            continue

        payload = {
            "moment": moment.label,
            "count": need,
            "already_chosen": [
                {"osis": r.osis, "reference": format_reference(parse_osis(r.osis))}
                for r in approved
            ],
            "candidates": [_candidate_json(c, passages) for c in candidates],
        }
        try:
            check = partial(_check_moment, allowed=frozenset(by_osis), count=need)
            picks = _ask(model, MOMENT_LIST, payload, MomentPicks, check, moment.id, report)
        except _GroupFailed as failure:
            report.failed[moment.id] = failure.problems
            continue
        free = sorted(set(range(1, MOMENT_LIST_SIZE + 1)) - {r.position for r in approved})
        new_rows = [
            DraftRow(
                kind=MOMENT_VERSE,
                group_key=moment.id,
                item_key=pick.osis,
                position=position,
                osis=pick.osis,
                source=by_osis[pick.osis].source,
                rationale=pick.rationale.strip(),
                model=model.name,
                prompt_version=MOMENT_LIST,
                run_id=run_id,
            )
            for pick, position in zip(picks.verses, free, strict=True)
        ]
        try:
            replace_drafts(conn, MOMENT_VERSE, moment.id, new_rows, now)
        except DraftError as error:
            report.failed[moment.id] = [str(error)]
            continue
        except psycopg.Error as error:
            report.failed[moment.id] = [f"database write failed: {error}"]
            continue
        report.written[moment.id] = len(new_rows)
    return report


def month_dates(month: int) -> list[str]:
    days = calendar.monthrange(_COMMON_YEAR, month)[1]
    return [f"{month:02d}-{day:02d}" for day in range(1, days + 1)]


def draft_votd(
    conn: psycopg.Connection,
    model: DraftModel,
    data: HolyAlgorithmData,
    months: Sequence[int],
    *,
    run_id: str,
    now: datetime,
) -> DraftReport:
    check_drafts_schema(conn)
    report = DraftReport(
        run_id=run_id, kind="votd", model=model.name, reasoning_effort=config.REASONING_EFFORT
    )
    existing = existing_rows(conn, VOTD)
    # A verse is used once a year: approved anywhere, or every persisted draft.
    used = {
        r.osis
        for group, rows in existing.items()
        for r in rows
        if r.status in ("approved", "draft")
    }
    all_candidates = votd_candidates(data)
    passages = bsb_passages(conn, [c.osis for c in all_candidates])
    all_candidates = _usable(all_candidates, passages, report, "all")

    for month in months:
        group = f"{month:02d}"
        reserved_for_other_months = {
            o for m in range(1, 13) if m != month for o in devotionals_for_month(data, m)
        }
        rows = existing.get(group, [])
        approved = {r.item_key for r in rows if r.status == "approved"}
        rejected = {r.osis for r in rows if r.status == "rejected"}
        dates = [d for d in month_dates(month) if d not in approved]
        if not dates:
            report.skipped.append(group)
            continue
        replaceable = {r.osis for r in rows if r.status == "draft"}
        pool_used = used - replaceable
        pool = [
            c
            for c in all_candidates
            if c.osis not in pool_used
            and c.osis not in rejected
            and c.osis not in reserved_for_other_months
        ]
        by_osis = {c.osis: c for c in pool}
        assigned = devotionals_for_month(data, month)
        approved_osis = {r.osis for r in rows if r.status == "approved"}
        unavailable = [
            o for o in assigned if o not in by_osis and o not in approved_osis and o not in rejected
        ]
        if unavailable:
            report.failed[group] = [
                f"{o} (assigned devotional) is unavailable in the BSB passage index"
                for o in unavailable
            ]
            continue
        must = [o for o in assigned if o in by_osis]

        payload = {
            "month": calendar.month_name[month],
            "dates": dates,
            "must_include": must,
            "candidates": [_candidate_json(c, passages) for c in pool],
        }
        try:
            check = partial(_check_month, allowed=frozenset(by_osis), dates=dates, must=must)
            picks = _ask(model, VOTD_MONTH, payload, MonthPicks, check, group, report)
        except _GroupFailed as failure:
            report.failed[group] = failure.problems
            continue
        new_rows = [
            DraftRow(
                kind=VOTD,
                group_key=group,
                item_key=day.date,
                position=int(day.date[3:]),
                osis=day.osis,
                source=by_osis[day.osis].source,
                rationale=day.rationale.strip(),
                model=model.name,
                prompt_version=VOTD_MONTH,
                run_id=run_id,
            )
            for day in sorted(picks.days, key=lambda d: d.date)
        ]
        try:
            replace_drafts(conn, VOTD, group, new_rows, now)
        except DraftError as error:
            report.failed[group] = [str(error)]
            continue
        except psycopg.Error as error:
            report.failed[group] = [f"database write failed: {error}"]
            continue
        used -= replaceable
        used |= {r.osis for r in new_rows}
        report.written[group] = len(new_rows)
    return report


def _approved_verses(conn: psycopg.Connection) -> list[str]:
    rows = conn.execute(
        "SELECT osis FROM drafts "
        "WHERE kind IN ('moment_verse', 'votd') AND status = 'approved' "
        "ORDER BY osis"
    ).fetchall()
    return sorted({osis for (osis,) in rows})


def _draft_approved_copy(
    conn: psycopg.Connection,
    model: DraftModel,
    kind: str,
    prompt_version: str,
    *,
    run_id: str,
    now: datetime,
) -> DraftReport:
    check_drafts_schema(conn)
    report = DraftReport(
        run_id=run_id, kind=kind, model=model.name, reasoning_effort=config.REASONING_EFFORT
    )
    approved_verses = _approved_verses(conn)
    passages = bsb_passages(conn, approved_verses)
    existing = existing_rows(conn, kind)
    for osis in approved_verses:
        rows = existing.get(osis, [])
        if any(row.status == "approved" for row in rows):
            report.skipped.append(osis)
            continue
        if osis not in passages:
            report.failed[osis] = ["approved verse has no BSB passage"]
            continue
        rejected = {row.osis for row in rows if row.status == "rejected"}
        if osis in rejected:
            report.failed[osis] = ["rejected content cannot be drafted again"]
            continue

        if kind == NOTE:
            payload = {
                "osis": osis,
                "reference": format_reference(parse_osis(osis)),
                "text": passages[osis].text,
                "related_approved_verses": approved_verses,
            }
            try:

                def check_note(pick: NotePick, expected: str = osis) -> list[str]:
                    problems: list[str] = []
                    if pick.osis != expected:
                        problems.append(f"wrong osis: {pick.osis}")
                    if not pick.note.strip():
                        problems.append("note is required")
                    if _pack_text_length(pick.note.strip()) > 500:
                        problems.append("note exceeds 500 UTF-16 code units")
                    if not pick.rationale.strip():
                        problems.append("rationale is required")
                    return problems

                note_result = _ask(
                    model,
                    prompt_version,
                    payload,
                    NotePick,
                    check_note,
                    osis,
                    report,
                )
            except _GroupFailed as failure:
                report.failed[osis] = failure.problems
                continue
            assert isinstance(note_result, NotePick)
            row = DraftRow(
                kind=NOTE,
                group_key=osis,
                item_key=osis,
                position=1,
                osis=osis,
                source="holy_algorithm",
                rationale=note_result.rationale.strip(),
                model=model.name,
                prompt_version=prompt_version,
                run_id=run_id,
                payload={"note": note_result.note.strip()},
            )
        else:
            payload = {
                "osis": osis,
                "reference": format_reference(parse_osis(osis)),
                "text": passages[osis].text,
                "related_candidates": approved_verses,
            }

            def check_context(pick: ContextPick, expected: str = osis) -> list[str]:
                problems: list[str] = []
                if pick.osis != expected:
                    problems.append(f"wrong osis: {pick.osis}")
                if not pick.about.strip():
                    problems.append("about is required")
                if _pack_text_length(pick.about.strip()) > 2000:
                    problems.append("about exceeds 2000 UTF-16 code units")
                if (
                    pick.did_you_know
                    and pick.did_you_know.strip()
                    and _pack_text_length(pick.did_you_know.strip()) > 2000
                ):
                    problems.append("did_you_know exceeds 2000 UTF-16 code units")
                if not pick.rationale.strip():
                    problems.append("rationale is required")
                repeats = sorted(
                    {
                        related
                        for related in pick.related_verses
                        if pick.related_verses.count(related) > 1
                    }
                )
                if repeats:
                    problems.append(f"related verses repeat: {repeats}")
                if any(related not in approved_verses for related in pick.related_verses):
                    problems.append("a related verse isn't an approved verse")
                if len(pick.related_verses) > 8:
                    problems.append("at most 8 related verses")
                return problems

            try:
                context_result = _ask(
                    model,
                    prompt_version,
                    payload,
                    ContextPick,
                    check_context,
                    osis,
                    report,
                )
            except _GroupFailed as failure:
                report.failed[osis] = failure.problems
                continue
            assert isinstance(context_result, ContextPick)
            context_payload: dict[str, object] = {
                "about": context_result.about.strip(),
                "relatedVerses": context_result.related_verses,
            }
            if context_result.did_you_know and context_result.did_you_know.strip():
                context_payload["didYouKnow"] = context_result.did_you_know.strip()
            row = DraftRow(
                kind=CONTEXT,
                group_key=osis,
                item_key=osis,
                position=1,
                osis=osis,
                source="holy_algorithm",
                rationale=context_result.rationale.strip(),
                model=model.name,
                prompt_version=prompt_version,
                run_id=run_id,
                payload=context_payload,
            )

        try:
            replace_drafts(conn, kind, osis, [row], now)
        except (DraftError, psycopg.Error) as error:
            report.failed[osis] = [str(error)]
            continue
        report.written[osis] = 1
    return report


def draft_notes(
    conn: psycopg.Connection,
    model: DraftModel,
    *,
    run_id: str,
    now: datetime,
) -> DraftReport:
    return _draft_approved_copy(conn, model, NOTE, NOTES_VERSE, run_id=run_id, now=now)


def draft_context(
    conn: psycopg.Connection,
    model: DraftModel,
    *,
    run_id: str,
    now: datetime,
) -> DraftReport:
    return _draft_approved_copy(conn, model, CONTEXT, CONTEXT_VERSE, run_id=run_id, now=now)


def write_report(report: DraftReport, out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / "draft-report.json"
    body = {**report.model_dump(), "cost_usd": round(report.cost_usd, 6), "ok": report.ok}
    path.write_text(json.dumps(body, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return path
