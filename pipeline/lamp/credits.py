"""The credited datasets as table rows: what `lamp load` writes to `datasets` and
`dataset_files` in Postgres, so `/v1/sources` reads the Holy Algorithm credit from the
database like the translations' sources.

The values come from the pinned record in lamp/sources.py, the same one `lamp validate`
writes into holy_algorithm.json's `attribution`, so a re-pin updates them with no API
change. They don't go into bible.db: the app gets the credit from pack metadata.

The Postgres tables are defined in apps/api/src/db/schema.ts (drizzle). CREDIT_TABLES lists
their columns in schema order; `lamp load` checks the live database against it.
"""

from collections.abc import Sequence
from dataclasses import dataclass

from pydantic import BaseModel, ConfigDict

from lamp.rows import Table
from lamp.sources import Dataset


class _Row(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class DatasetRow(_Row):
    id: str
    title: str
    creator: str
    homepage: str
    version: str
    doi: str
    license: str
    license_url: str
    credit: str


class DatasetFileRow(_Row):
    dataset_id: str
    name: str
    url: str
    sha256: str


# Parents before children, as in lamp.rows.TABLES.
CREDIT_TABLES: tuple[Table, ...] = (
    Table(
        "datasets",
        (
            "id",
            "title",
            "creator",
            "homepage",
            "version",
            "doi",
            "license",
            "license_url",
            "credit",
        ),
        ("id",),
    ),
    Table("dataset_files", ("dataset_id", "name", "url", "sha256"), ("dataset_id", "name")),
)


@dataclass(frozen=True, slots=True)
class CreditRows:
    """Every credit row: the datasets as given, each followed by its files in pin order."""

    datasets: tuple[DatasetRow, ...]
    dataset_files: tuple[DatasetFileRow, ...]

    def table(self, name: str) -> Sequence[BaseModel]:
        tables: dict[str, Sequence[BaseModel]] = {
            "datasets": self.datasets,
            "dataset_files": self.dataset_files,
        }
        return tables[name]


def credit_rows(datasets: Sequence[Dataset]) -> CreditRows:
    return CreditRows(
        datasets=tuple(
            DatasetRow(
                id=d.id,
                title=d.title,
                creator=d.creator,
                homepage=d.homepage,
                version=d.version,
                doi=d.doi,
                license=d.license,
                license_url=d.license_url,
                credit=d.credit,
            )
            for d in datasets
        ),
        dataset_files=tuple(
            DatasetFileRow(dataset_id=d.id, name=f.name, url=f.url, sha256=f.sha256)
            for d in datasets
            for f in d.files
        ),
    )
