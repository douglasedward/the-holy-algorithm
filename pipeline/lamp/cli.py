"""The `lamp` command: one entry point for every pipeline step."""

import argparse
import sys
from collections.abc import Sequence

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
    "ingest": "Fetch and cache the Bible text and the Holy Algorithm open data.",
    "normalize": "Normalize verses and references to OSIS IDs.",
    "validate": "Validate every reference against the text; write out/report.json.",
    "load": "Load books and verses into Postgres.",
    "embed": "Embed every verse into pgvector (calls OpenAI).",
    "build-bible-db": "Build apps/mobile/assets/bible.db.",
    "pack": "Build the versioned data pack files.",
    "all": "Run the pipeline steps in order.",
    "draft": "Draft curated content with OpenAI as status 'draft' (run on purpose only).",
}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="lamp", description="Lamp data pipeline.")
    commands = parser.add_subparsers(dest="command", metavar="<command>", required=True)
    for name in COMMANDS:
        commands.add_parser(name, help=HELP[name], description=HELP[name])
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    print(f"lamp {args.command}: not implemented yet.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
