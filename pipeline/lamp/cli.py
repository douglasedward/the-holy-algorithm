"""The `lamp` command: one entry point for every pipeline step."""

import argparse
import json
import os
import sys
from collections.abc import Callable, Sequence
from datetime import UTC, datetime
from pathlib import Path

import psycopg
from pydantic import ValidationError

from lamp.bible import BibleText, read_bible, write_bible
from lamp.bible_db import BibleDbError, build_bible_db
from lamp.credits import credit_rows
from lamp.draft.errors import DraftError
from lamp.holy_algorithm import DatasetError, HolyAlgorithmData, read_tables
from lamp.ingest import SourceError, ingest, load_source, read_pinned
from lamp.load import LoadError, connect, load
from lamp.moments import MOMENT_IDS, MOMENTS
from lamp.normalize import NormalizeError, align, normalize_translation
from lamp.pack import PackError, current_version, write_bundled_packs
from lamp.rows import RowsError, bible_rows
from lamp.sources import HOLY_ALGORITHM, SOURCES
from lamp.validate import ValidateError, validate, write_outputs
from lamp.verse_index import VerseIndex

# The pipeline/ folder: the cache and the outputs live under it.
PIPELINE_DIR = Path(__file__).resolve().parents[1]

# The steps `all` runs, in order, as listed in context/code-standards.md. None of them
# spends money, and the same pinned input always gives the same output.
STEPS: tuple[str, ...] = (
    "ingest",
    "normalize",
    "validate",
    "load",
    "build-bible-db",
    "pack",
)

# Commands that run only on purpose. `embed` and `draft` call OpenAI: they cost money and
# aren't deterministic, so `all` never runs them (decided 2026-12-14).
COMMANDS: tuple[str, ...] = (*STEPS, "embed", "all", "draft")

HELP: dict[str, str] = {
    "ingest": "Fetch the pinned Bible texts and Holy Algorithm tables into .cache/, checked.",
    "normalize": "Normalize the cached texts to OSIS-keyed verses in out/bible/.",
    "validate": "Resolve every Holy Algorithm reference against the text; write out/report.json.",
    "load": "Load the Bible text and the dataset credits into Postgres.",
    "embed": "Embed every verse into pgvector (calls OpenAI).",
    "build-bible-db": "Build apps/mobile/assets/bible.db.",
    "pack": "Copy the current published pack version into the app's bundled pack set.",
    "all": "Run the pipeline steps in order (never embed or draft).",
    "draft": "Draft moment lists, verses of the day, notes or context with OpenAI, "
    "as status 'draft' "
    "(run on purpose only; costs money).",
}


def run_ingest(root: Path) -> None:
    ingest(SOURCES, root / ".cache")
    print(f"ingest: {len(SOURCES)} Bible texts cached and verified.")
    ingest(HOLY_ALGORITHM.files, root / ".cache")
    print(f"ingest: {len(HOLY_ALGORITHM.files)} Holy Algorithm tables cached and verified.")


def run_normalize(root: Path) -> None:
    texts = [normalize_translation(s, load_source(root / ".cache", s)) for s in SOURCES]
    aligned = align(texts, {s.translation: s.omitted for s in SOURCES})
    for text in aligned:
        path = root / "out" / "bible" / f"{text.translation}.json"
        write_bible(text, path)
        verses = [v for b in text.books for c in b.chapters for v in c.verses]
        omitted = sum(v.omitted for v in verses)
        print(f"normalize: {text.translation}: {len(verses)} verses, {omitted} omitted -> {path}")


def run_validate(root: Path) -> None:
    cache, out = root / ".cache", root / "out"
    files = {f.name: read_pinned(cache, f) for f in HOLY_ALGORITHM.files}
    tables = read_tables(HOLY_ALGORITHM, files)
    indexes = {}
    for source in SOURCES:
        path = out / "bible" / f"{source.translation}.json"
        if not path.exists():
            raise ValidateError(f"{path} is missing: run `uv run lamp normalize` first.")
        indexes[source.translation] = VerseIndex.from_text(read_bible(path))
    report, data = validate(HOLY_ALGORITHM, tables, indexes)
    write_outputs(report, data, out)
    checked = sum(report.checked.values())
    if not report.ok:
        raise ValidateError(
            f"{len(report.unresolved)} of {checked} references don't resolve; "
            f"see {out / 'report.json'}"
        )
    print(f"validate: {checked} references resolve in {len(indexes)} translations -> {out}")


class StepError(Exception):
    """A step's input or configuration is missing."""


def bundled_packs_dir(root: Path) -> Path:
    """The app's bundled pack set: apps/mobile/assets/packs/, beside pipeline/."""
    return root.parent / "apps" / "mobile" / "assets" / "packs"


def bible_db_path(root: Path) -> Path:
    """The app's bundled Bible: apps/mobile/assets/bible.db, beside pipeline/."""
    return root.parent / "apps" / "mobile" / "assets" / "bible.db"


def read_texts(root: Path) -> list[BibleText]:
    texts = []
    for source in SOURCES:
        path = root / "out" / "bible" / f"{source.translation}.json"
        if not path.exists():
            raise StepError(f"{path} is missing: run `uv run lamp normalize` first.")
        texts.append(read_bible(path))
    return texts


def run_load(root: Path) -> None:
    url = database_url()
    rows = bible_rows(read_texts(root))
    with connect(url) as conn:
        counts = load(conn, rows, credit_rows([HOLY_ALGORITHM]))
    for table, c in counts.items():
        print(
            f"load: {table}: {c.rows} rows "
            f"({c.inserted} inserted, {c.updated} updated, {c.deleted} deleted)"
        )


def run_build_bible_db(root: Path) -> None:
    rows = bible_rows(read_texts(root))
    path = bible_db_path(root)
    build_bible_db(rows, path)
    size = path.stat().st_size / 1_000_000
    print(f"build-bible-db: {len(rows.verses)} verses, {size:.1f} MB -> {path}")


def database_url() -> str:
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise StepError(
            "DATABASE_URL isn't set. Copy .env.example to .env, set it, and run "
            "`uv run --env-file .env lamp <step>`."
        )
    return url


def read_holy_algorithm(root: Path) -> HolyAlgorithmData:
    path = root / "out" / "holy_algorithm.json"
    if not path.exists():
        raise StepError(f"{path} is missing: run `uv run lamp validate` first.")
    try:
        return HolyAlgorithmData.model_validate_json(path.read_bytes())
    except OSError as error:
        raise StepError(f"can't read {path}: {error}") from error
    except ValidationError as error:
        raise StepError(f"{path} isn't valid Holy Algorithm data: {error}") from error


def run_draft(root: Path, args: argparse.Namespace) -> None:
    if args.kind == "moments" and args.month is not None:
        raise StepError("lamp draft moments doesn't accept --month; use --moment")
    if args.kind == "votd" and args.moment is not None:
        raise StepError("lamp draft votd doesn't accept --moment; use --month")
    if args.kind in ("notes", "context") and (args.moment is not None or args.month is not None):
        raise StepError(f"lamp draft {args.kind} doesn't accept --moment or --month")

    # Imported here so the other steps never load the OpenAI SDK.
    from openai import OpenAI

    from lamp.draft import config
    from lamp.draft.model import OpenAIDraftModel
    from lamp.draft.run import (
        DraftReport,
        draft_context,
        draft_moments,
        draft_notes,
        draft_votd,
        write_report,
    )

    now = datetime.now(UTC)
    run_id = now.strftime("%Y%m%dT%H%M%SZ")

    def preflight_error(error: StepError) -> StepError:
        report = DraftReport(
            run_id=run_id,
            kind=args.kind,
            model=config.MODEL,
            reasoning_effort=config.REASONING_EFFORT,
            failed={"__preflight__": [str(error)]},
        )
        path = write_report(report, root / "out")
        return StepError(f"draft: {error}; see {path}")

    try:
        url = database_url()
        if not os.environ.get("OPENAI_API_KEY"):
            raise StepError("OPENAI_API_KEY isn't set: add it to .env (see .env.example).")
        data = read_holy_algorithm(root)
    except StepError as error:
        raise preflight_error(error) from error
    model = OpenAIDraftModel(OpenAI())
    try:
        with psycopg.connect(url, autocommit=True, connect_timeout=15) as conn:
            if args.kind == "moments":
                moments = [m for m in MOMENTS if args.moment in (None, m.id)]
                report = draft_moments(conn, model, data, moments, run_id=run_id, now=now)
            elif args.kind == "votd":
                months = [args.month] if args.month else list(range(1, 13))
                report = draft_votd(conn, model, data, months, run_id=run_id, now=now)
            elif args.kind == "notes":
                report = draft_notes(conn, model, run_id=run_id, now=now)
            else:
                report = draft_context(conn, model, run_id=run_id, now=now)
    except (DraftError, psycopg.Error) as error:
        report = DraftReport(
            run_id=run_id,
            kind=args.kind,
            model=model.name,
            reasoning_effort=config.REASONING_EFFORT,
            failed={"__run__": [str(error)]},
        )
        path = write_report(report, root / "out")
        raise StepError(f"draft: {error}; see {path}") from error
    path = write_report(report, root / "out")
    for group, count in report.written.items():
        print(f"draft: {args.kind}: {group}: {count} drafted")
    for group in report.skipped:
        print(f"draft: {args.kind}: {group}: already approved, skipped")
    tokens_in = sum(c.input_tokens for c in report.calls)
    tokens_out = sum(c.output_tokens for c in report.calls)
    print(
        f"draft: {len(report.calls)} calls to {report.model}, {tokens_in:,} tokens in, "
        f"{tokens_out:,} out, about ${report.cost_usd:.2f} -> {path}"
    )
    if not report.ok:
        failed = ", ".join(f"{g} ({'; '.join(p)})" for g, p in report.failed.items())
        raise StepError(f"{len(report.failed)} groups failed and wrote nothing: {failed}")


def run_embed(root: Path) -> None:
    if not os.environ.get("OPENAI_API_KEY"):
        raise StepError("OPENAI_API_KEY isn't set: add it to .env (see .env.example).")
    from openai import OpenAI

    from lamp.embed import MODEL, EmbedError, embed_bsbs

    bsb = next(text for text in read_texts(root) if text.translation == "BSB")
    verses = [
        (verse.osis, verse.text)
        for book in bsb.books
        for chapter in book.chapters
        for verse in chapter.verses
        if not verse.omitted and verse.text is not None
    ]
    try:
        with psycopg.connect(database_url(), connect_timeout=15) as conn:
            result = embed_bsbs(conn, OpenAI(timeout=60), verses)
    except (EmbedError, psycopg.Error) as error:
        raise StepError(f"embed: {error}") from error
    report = {
        "ok": True,
        "model": MODEL,
        "rows": result.rows,
        "input_tokens": result.input_tokens,
    }
    path = root / "out" / "embed-report.json"
    path.write_text(json.dumps(report, ensure_ascii=False) + "\n", encoding="utf-8")
    print(
        f"embed: {result.rows} BSB verses, {result.input_tokens:,} tokens in, "
        f"model {MODEL} -> {path}"
    )


def run_pack(root: Path) -> None:
    try:
        with connect(database_url()) as conn:
            pack = current_version(conn)
    except (PackError, LoadError, StepError, OSError, psycopg.Error) as error:
        path = root / "out" / "pack-report.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            json.dumps({"ok": False, "error": str(error)}, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        raise StepError(f"pack: {error}") from error
    if pack is None:
        report_path = root / "out" / "pack-report.json"
        if report_path.exists():
            report_path.unlink()
        print("pack: no pack version is published yet; the bundled pack set is unchanged.")
        return
    out = bundled_packs_dir(root)
    try:
        write_bundled_packs(pack, out)
    except OSError as error:
        path = root / "out" / "pack-report.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            json.dumps({"ok": False, "error": str(error)}, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        raise StepError(f"pack: couldn't write the bundled pack set: {error}") from error
    report_path = root / "out" / "pack-report.json"
    if report_path.exists():
        report_path.unlink()
    print(f"pack: version {pack.version}, {len(pack.files)} files -> {out}")


def run_all(root: Path) -> None:
    for name in STEPS:
        step = IMPLEMENTED.get(name)
        if step is None:
            print(f"all: skipping {name}: not implemented yet.")
            continue
        step(root)


IMPLEMENTED: dict[str, Callable[[Path], None]] = {
    "ingest": run_ingest,
    "normalize": run_normalize,
    "validate": run_validate,
    "load": run_load,
    "build-bible-db": run_build_bible_db,
    "pack": run_pack,
}

# Commands with their own runner that aren't steps.
RUNNERS: dict[str, Callable[[Path], None]] = {**IMPLEMENTED, "all": run_all, "embed": run_embed}

# Commands that take arguments of their own.
ARG_RUNNERS: dict[str, Callable[[Path, argparse.Namespace], None]] = {"draft": run_draft}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="lamp", description="Lamp data pipeline.")
    commands = parser.add_subparsers(dest="command", metavar="<command>", required=True)
    for name in COMMANDS:
        command = commands.add_parser(name, help=HELP[name], description=HELP[name])
        if name == "draft":
            command.add_argument("kind", choices=("moments", "votd", "notes", "context"))
            command.add_argument("--moment", choices=MOMENT_IDS, help="only this moment")
            command.add_argument(
                "--month", type=int, choices=range(1, 13), metavar="1-12", help="only this month"
            )
    return parser


def main(argv: Sequence[str] | None = None, *, root: Path = PIPELINE_DIR) -> int:
    args = build_parser().parse_args(argv)
    step = RUNNERS.get(args.command)
    arg_step = ARG_RUNNERS.get(args.command)
    if step is None and arg_step is None:
        print(f"lamp {args.command}: not implemented yet.", file=sys.stderr)
        return 1
    try:
        if step is not None:
            step(root)
        elif arg_step is not None:
            arg_step(root, args)
    except (
        SourceError,
        NormalizeError,
        DatasetError,
        ValidateError,
        RowsError,
        LoadError,
        BibleDbError,
        DraftError,
        PackError,
        StepError,
    ) as error:
        print(f"lamp {args.command}: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
