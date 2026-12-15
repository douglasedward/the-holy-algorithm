"""The versioned prompt files. A wording change is a new file and a new version, and each
draft row records the version that made it."""

from pathlib import Path

PROMPTS_DIR = Path(__file__).resolve().parent

MOMENT_LIST = "moment_list.v1"
VOTD_MONTH = "votd_month.v1"
NOTES_VERSE = "notes_verse.v1"
CONTEXT_VERSE = "context_verse.v1"


def read_prompt(version: str) -> str:
    return (PROMPTS_DIR / f"{version}.md").read_text(encoding="utf-8")
