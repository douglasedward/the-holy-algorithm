"""`lamp validate`: resolve every Holy Algorithm reference to OSIS IDs against the text.

A reference resolves when it parses, names verses (not a whole chapter), and every verse
it covers has text in BSB, KJV and WEB. Every one that doesn't is listed in
out/report.json, and the run fails: nothing is silently dropped. The validated dataset is
written to out/holy_algorithm.json only when the report is empty.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict

from lamp.holy_algorithm import (
    Attribution,
    Devotional,
    HolyAlgorithmData,
    Tables,
    Topic,
    TopicVerse,
    VerseMeaning,
    VerseRef,
    find_citations,
)
from lamp.refs import Ref, RefError, RefErrorCode, format_osis, parse_reference
from lamp.sources import Dataset, Translation
from lamp.verse_index import VerseIndex, VerseProblem

Reason = RefErrorCode | VerseProblem | Literal["not_a_verse", "unrecognized_citation"]
TableName = Literal["topics", "topic_verses", "verse_meanings", "devotionals"]
TABLES: tuple[TableName, ...] = ("topics", "topic_verses", "verse_meanings", "devotionals")


class ValidateError(Exception):
    """References that don't resolve. The report lists them; the run stops."""


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Unresolved(_Model):
    table: TableName
    row: int
    """1-based data row in the table, not counting the header."""
    field: Literal["reference", "answer"]
    reference: str
    reason: Reason
    translation: Translation | None = None
    """Set when the reference parses but a translation can't show a verse."""
    osis: str | None = None
    """The verse that's missing or omitted."""


class Report(_Model):
    ok: bool
    checked: dict[TableName, int]
    """References checked per table (for topics, the citations in the answers)."""
    unresolved: list[Unresolved]


@dataclass
class _Resolver:
    indexes: Sequence[VerseIndex]
    unresolved: list[Unresolved] = field(default_factory=list)
    checked: dict[TableName, int] = field(default_factory=lambda: dict.fromkeys(TABLES, 0))

    def resolve(
        self, table: TableName, row: int, text: str, *, where: Literal["reference", "answer"]
    ) -> VerseRef | None:
        """The reference as OSIS IDs, or None after recording why it doesn't resolve."""
        self.checked[table] += 1

        def fail(
            reason: Reason, translation: Translation | None = None, osis: str | None = None
        ) -> None:
            self.unresolved.append(
                Unresolved(
                    table=table,
                    row=row,
                    field=where,
                    reference=text,
                    reason=reason,
                    translation=translation,
                    osis=osis,
                )
            )

        try:
            ref = parse_reference(text)
        except RefError as error:
            fail(error.code)
            return None
        if ref.start.verse is None:
            fail("not_a_verse")
            return None
        problems = [(i.translation, p) for i in self.indexes for p in i.problems(ref)]
        for translation, (reason, osis) in problems:
            fail(reason, translation, osis)
        if problems:
            return None
        return VerseRef(
            reference=text,
            osis=format_osis(ref),
            start=format_osis(Ref(ref.book, ref.start, ref.start)),
            end=format_osis(Ref(ref.book, ref.end, ref.end)),
        )

    def unrecognized(self, table: TableName, row: int, text: str) -> None:
        self.checked[table] += 1
        self.unresolved.append(
            Unresolved(
                table=table, row=row, field="answer", reference=text, reason="unrecognized_citation"
            )
        )


def validate(
    dataset: Dataset, tables: Tables, indexes: Mapping[Translation, VerseIndex]
) -> tuple[Report, HolyAlgorithmData | None]:
    """Resolve every reference; the data comes back only if all of them resolve."""
    r = _Resolver(indexes=[indexes[t] for t in sorted(indexes)])

    topics: list[Topic] = []
    by_topic: dict[str, list[TopicVerse]] = {t.topic: [] for t in tables.topics}
    for row, tv in enumerate(tables.topic_verses, start=1):
        ref = r.resolve("topic_verses", row, tv.reference, where="reference")
        if ref is not None:
            by_topic[tv.topic].append(TopicVerse(position=tv.position, ref=ref))
    for row, t in enumerate(tables.topics, start=1):
        citations = find_citations(t.answer)
        resolved: dict[str, VerseRef] = {}
        for text in citations.found:
            ref = r.resolve("topics", row, text, where="answer")
            if ref is not None:
                resolved.setdefault(ref.osis, ref)
        for text in citations.unrecognized:
            r.unrecognized("topics", row, text)
        topics.append(
            Topic(
                topic=t.topic,
                question=t.question,
                answer=t.answer,
                citations=list(resolved.values()),
                url=t.url,
                verses=sorted(by_topic[t.topic], key=lambda v: v.position),
            )
        )

    meanings: list[VerseMeaning] = []
    for row, m in enumerate(tables.verse_meanings, start=1):
        ref = r.resolve("verse_meanings", row, m.reference, where="reference")
        if ref is not None:
            meanings.append(
                VerseMeaning(ref=ref, meaning=m.meaning, takeaway=m.takeaway, url=m.url)
            )

    devotionals: list[Devotional] = []
    for row, d in enumerate(tables.devotionals, start=1):
        ref = r.resolve("devotionals", row, d.reference, where="reference")
        if ref is not None:
            devotionals.append(
                Devotional(
                    day=d.day,
                    title=d.title,
                    ref=ref,
                    meaning=d.meaning,
                    question=d.question,
                    prayer=d.prayer,
                    url=d.url,
                )
            )

    report = Report(ok=not r.unresolved, checked=r.checked, unresolved=r.unresolved)
    if not report.ok:
        return report, None
    data = HolyAlgorithmData(
        attribution=Attribution.of(dataset),
        topics=topics,
        verse_meanings=meanings,
        devotionals=sorted(devotionals, key=lambda d: d.day),
    )
    return report, data


def write_outputs(report: Report, data: HolyAlgorithmData | None, out_dir: Path) -> None:
    """Write the report, and the data only if it validated (removing a stale copy if not)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "report.json").write_text(report.model_dump_json(indent=2) + "\n", "utf-8")
    target = out_dir / "holy_algorithm.json"
    if data is None:
        target.unlink(missing_ok=True)
    else:
        target.write_text(data.model_dump_json() + "\n", "utf-8")
