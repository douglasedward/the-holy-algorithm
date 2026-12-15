"""The `lamp` command: one entry point for every pipeline step."""

import argparse
import os
import sys
from collections.abc import Callable, Sequence
from pathlib import Path

from lamp.bible import BibleText, read_bible, write_bible
from lamp.bible_db import BibleDbError, build_bible_db
from lamp.credits import credit_rows
from lamp.holy_algorithm import DatasetError, read_tables
from lamp.ingest import SourceError, ingest, load_source, read_pinned
from lamp.load import LoadError, connect, load
from lamp.normalize import NormalizeError, align, normalize_translation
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
    "pack": "Build the versioned data pack files.",
    "all": "Run the pipeline steps in order (never embed or draft).",
    "draft": "Draft curated content with OpenAI as status 'draft' (run on purpose only).",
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
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise StepError(
            "DATABASE_URL isn't set. Copy .env.example to .env, set it, and run "
            "`uv run --env-file .env lamp load`."
        )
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
}

# Commands with their own runner that aren't steps.
RUNNERS: dict[str, Callable[[Path], None]] = {**IMPLEMENTED, "all": run_all}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="lamp", description="Lamp data pipeline.")
    commands = parser.add_subparsers(dest="command", metavar="<command>", required=True)
    for name in COMMANDS:
        commands.add_parser(name, help=HELP[name], description=HELP[name])
    return parser


def main(argv: Sequence[str] | None = None, *, root: Path = PIPELINE_DIR) -> int:
    args = build_parser().parse_args(argv)
    step = RUNNERS.get(args.command)
    if step is None:
        print(f"lamp {args.command}: not implemented yet.", file=sys.stderr)
        return 1
    try:
        step(root)
    except (
        SourceError,
        NormalizeError,
        DatasetError,
        ValidateError,
        RowsError,
        LoadError,
        BibleDbError,
        StepError,
    ) as error:
        print(f"lamp {args.command}: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
