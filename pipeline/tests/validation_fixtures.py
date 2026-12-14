"""The real Holy Algorithm tables and versification, as committed fixtures.

See tests/fixtures/write_validation_fixtures.py for how they're made.
"""

from functools import cache
from pathlib import Path

from pydantic import BaseModel, ConfigDict

from lamp.holy_algorithm import Tables, read_tables
from lamp.sources import HOLY_ALGORITHM, Translation
from lamp.verse_index import VerseIndex

FIXTURES = Path(__file__).resolve().parent / "fixtures"
HOLY_ALGORITHM_DIR = FIXTURES / "holy_algorithm"
VERSIFICATION = FIXTURES / "versification.json"


class Versification(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    indexes: list[VerseIndex]


def holy_algorithm_files() -> dict[str, bytes]:
    return {f.name: (HOLY_ALGORITHM_DIR / f.name).read_bytes() for f in HOLY_ALGORITHM.files}


@cache
def real_tables() -> Tables:
    return read_tables(HOLY_ALGORITHM, holy_algorithm_files())


@cache
def real_indexes() -> dict[Translation, VerseIndex]:
    fixture = Versification.model_validate_json(VERSIFICATION.read_bytes())
    return {index.translation: index for index in fixture.indexes}
