"""Write fixtures/api/bible-sample.json, the rows the API tests load: pipeline output.

The sample is the Bible and credit rows `lamp load` would write, cut to four chapters in
all three translations, plus every book (chapters reference them):

- Philippians 4, the golden chapter;
- Psalms 34 and 35, each with a superscription, for passages with and without a
  chapter's verse 1, cross-chapter ranges and chapter ranges;
- Acts 8, with 8:37 omitted in BSB and WEB.

Keys are the Postgres column names, so the API's test setup inserts each table's rows as
they are. Run `uv run lamp ingest` and `uv run lamp normalize` first, then
`uv run python tests/fixtures/write_api_fixtures.py`, and review the diff.
`tests/test_api_fixtures.py` checks the committed file against the golden text and the
pinned credit.
"""

import json
from pathlib import Path

from lamp.bible import BibleText, read_bible
from lamp.credits import CREDIT_TABLES, credit_rows
from lamp.rows import TABLES, bible_rows
from lamp.sources import HOLY_ALGORITHM, SOURCES

PIPELINE = Path(__file__).resolve().parents[2]
API_SAMPLE = PIPELINE.parent / "fixtures" / "api" / "bible-sample.json"

SAMPLE_CHAPTERS: tuple[str, ...] = ("PSA.34", "PSA.35", "ACT.8", "PHP.4")


def sample(text: BibleText) -> BibleText:
    """The translation cut to the sample chapters, in canonical order."""
    books = []
    for book in text.books:
        chapters = [c for c in book.chapters if c.osis in SAMPLE_CHAPTERS]
        if chapters:
            books.append(book.model_copy(update={"chapters": chapters}))
    return text.model_copy(update={"books": books})


def sample_tables(texts: list[BibleText]) -> dict[str, list[dict[str, object]]]:
    rows = bible_rows([sample(t) for t in texts])
    credits = credit_rows([HOLY_ALGORITHM])
    tables: dict[str, list[dict[str, object]]] = {}
    for table in TABLES:
        tables[table.name] = [r.model_dump() for r in rows.table(table.name)]
    for table in CREDIT_TABLES:
        tables[table.name] = [r.model_dump() for r in credits.table(table.name)]
    return tables


def main() -> None:
    texts = [read_bible(PIPELINE / "out" / "bible" / f"{s.translation}.json") for s in SOURCES]
    tables = sample_tables(texts)
    API_SAMPLE.parent.mkdir(parents=True, exist_ok=True)
    API_SAMPLE.write_text(json.dumps(tables, ensure_ascii=False, indent=2) + "\n", "utf-8")
    counts = ", ".join(f"{name} {len(rows)}" for name, rows in tables.items())
    print(f"wrote {API_SAMPLE.relative_to(PIPELINE.parent)} ({counts})")


if __name__ == "__main__":
    main()
