from pathlib import Path

import pytest

from lamp.bible import BibleText, Book, Chapter, SourceInfo, Verse, write_bible
from lamp.cli import COMMANDS, IMPLEMENTED, STEPS, build_parser, main
from lamp.ingest import cache_path
from lamp.sources import HOLY_ALGORITHM, SOURCES
from lamp.validate import Report
from tests.validation_fixtures import holy_algorithm_files


def test_every_command_is_registered() -> None:
    help_text = build_parser().format_help()
    for command in COMMANDS:
        assert command in help_text


def test_draft_is_not_a_pipeline_step() -> None:
    # `lamp all` runs STEPS; draft costs money and must never run by accident.
    assert "draft" not in STEPS


@pytest.mark.parametrize("command", [c for c in COMMANDS if c not in IMPLEMENTED])
def test_unimplemented_commands_fail_loudly(
    command: str, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert main([command], root=tmp_path) == 1
    assert "not implemented" in capsys.readouterr().err


def test_unknown_command_is_rejected() -> None:
    with pytest.raises(SystemExit) as exc:
        main(["publish-everything"])
    assert exc.value.code == 2


def test_command_is_required() -> None:
    with pytest.raises(SystemExit) as exc:
        main([])
    assert exc.value.code == 2


def test_ingest_normalize_and_validate_are_implemented() -> None:
    assert set(IMPLEMENTED) == {"ingest", "normalize", "validate"}


def test_normalize_without_a_cache_says_to_ingest_first(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert main(["normalize"], root=tmp_path) == 1
    assert "lamp ingest" in capsys.readouterr().err
    assert not (tmp_path / "out").exists()


def test_validate_without_a_cache_says_to_ingest_first(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert main(["validate"], root=tmp_path) == 1
    assert "lamp ingest" in capsys.readouterr().err
    assert not (tmp_path / "out").exists()


def cache_holy_algorithm(root: Path) -> None:
    files = holy_algorithm_files()
    for file in HOLY_ALGORITHM.files:
        path = cache_path(root / ".cache", file)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(files[file.name])


def test_validate_without_the_text_says_to_normalize_first(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    cache_holy_algorithm(tmp_path)

    assert main(["validate"], root=tmp_path) == 1
    assert "lamp normalize" in capsys.readouterr().err
    assert not (tmp_path / "out").exists()


def test_validate_fails_and_writes_the_report_when_references_do_not_resolve(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    cache_holy_algorithm(tmp_path)
    # A one-verse "Bible" (a placeholder word, not verse text): nothing the dataset cites.
    for source in SOURCES:
        text = BibleText(
            translation=source.translation,
            name="Test",
            source=SourceInfo(provider="helloao", id="TEST", url="u", sha256="s"),
            remaps=[],
            books=[
                Book(
                    id="GEN",
                    name="Genesis",
                    chapters=[Chapter(osis="GEN.1", verses=[Verse(osis="GEN.1.1", text="word")])],
                )
            ],
        )
        write_bible(text, tmp_path / "out" / "bible" / f"{source.translation}.json")

    assert main(["validate"], root=tmp_path) == 1

    assert "755 references don't resolve" in capsys.readouterr().err
    report = Report.model_validate_json((tmp_path / "out" / "report.json").read_bytes())
    assert not report.ok
    assert not (tmp_path / "out" / "holy_algorithm.json").exists()
