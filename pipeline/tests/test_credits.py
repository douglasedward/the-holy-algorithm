from lamp.credits import CREDIT_TABLES, credit_rows
from lamp.holy_algorithm import Attribution
from lamp.rows import values
from lamp.sources import HOLY_ALGORITHM


def test_the_rows_carry_the_same_credit_as_holy_algorithm_json() -> None:
    rows = credit_rows([HOLY_ALGORITHM])
    attribution = Attribution.of(HOLY_ALGORITHM)
    (dataset,) = rows.datasets
    assert dataset.id == "holy_algorithm"
    assert dataset.model_dump(exclude={"id"}) == attribution.model_dump(exclude={"files"})
    assert [(f.name, f.url, f.sha256) for f in rows.dataset_files] == [
        (f.name, f.url, f.sha256) for f in attribution.files
    ]
    assert {f.dataset_id for f in rows.dataset_files} == {"holy_algorithm"}


def test_the_credit_line_is_the_one_shown_to_people() -> None:
    (dataset,) = credit_rows([HOLY_ALGORITHM]).datasets
    assert dataset.credit == "Topic data: Holy Algorithm (holyalgorithm.app), CC BY 4.0"


def test_every_row_has_a_value_for_each_column() -> None:
    rows = credit_rows([HOLY_ALGORITHM])
    for table in CREDIT_TABLES:
        for row in rows.table(table.name):
            assert len(values(table, row)) == len(table.columns)
            assert set(row.model_dump()) == set(table.columns)
