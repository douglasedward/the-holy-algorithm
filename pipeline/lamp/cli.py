"""The `lamp` command: one entry point for every pipeline step."""

import argparse
import sys
from collections.abc import Callable, Sequence
from pathlib import Path

from lamp.bible import read_bible, write_bible
from lamp.holy_algorithm import DatasetError, read_tables
from lamp.ingest import SourceError, ingest, load_source, read_pinned
from lamp.normalize import NormalizeError, align, normalize_translation
from lamp.sources import HOLY_ALGORITHM, SOURCES
from lamp.validate import ValidateError, validate, write_outputs
from lamp.verse_index import VerseIndex

# The pipeline/ folder: the cache and the outputs live under it.
PIPELINE_DIR = Path(__file__).resolve().parents[1]

# The deterministic steps, in run order, as listed in context/code-standards.md.
STEPS: tuple[str, ...] = (
    "ingest",
    "normalize",
    "validate",
    "load",
    "embed",
    "build-bible-db",
    "pack",
)

# Commands that are not plain steps. `draft` calls OpenAI, costs money and is not
# deterministic, so `all` never runs it.
COMMANDS: tuple[str, ...] = (*STEPS, "all", "draft")

HELP: dict[str, str] = {
    "ingest": "Fetch the pinned Bible texts and Holy Algorithm tables into .cache/, checked.",
    "normalize": "Normalize the cached texts to OSIS-keyed verses in out/bible/.",
    "validate": "Resolve every Holy Algorithm reference against the text; write out/report.json.",
    "load": "Load books and verses into Postgres.",
    "embed": "Embed every verse into pgvector (calls OpenAI).",
    "build-bible-db": "Build apps/mobile/assets/bible.db.",
    "pack": "Build the versioned data pack files.",
    "all": "Run the pipeline steps in order.",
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


IMPLEMENTED: dict[str, Callable[[Path], None]] = {
    "ingest": run_ingest,
    "normalize": run_normalize,
    "validate": run_validate,
}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="lamp", description="Lamp data pipeline.")
    commands = parser.add_subparsers(dest="command", metavar="<command>", required=True)
    for name in COMMANDS:
        commands.add_parser(name, help=HELP[name], description=HELP[name])
    return parser


def main(argv: Sequence[str] | None = None, *, root: Path = PIPELINE_DIR) -> int:
    args = build_parser().parse_args(argv)
    step = IMPLEMENTED.get(args.command)
    if step is None:
        print(f"lamp {args.command}: not implemented yet.", file=sys.stderr)
        return 1
    try:
        step(root)
    except (SourceError, NormalizeError, DatasetError, ValidateError) as error:
        print(f"lamp {args.command}: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
