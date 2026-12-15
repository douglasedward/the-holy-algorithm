import sqlite3
from pathlib import Path

import pytest

from lamp import cli
from lamp.bible import BibleText, Book, Chapter, SourceInfo, Verse, write_bible
from lamp.cli import COMMANDS, IMPLEMENTED, RUNNERS, STEPS, build_parser, main
from lamp.ingest import cache_path
from lamp.sources import HOLY_ALGORITHM, SOURCES
from lamp.validate import Report
from tests.bible_fixtures import sample_texts
from tests.validation_fixtures import holy_algorithm_files


def test_every_command_is_registered() -> None:
    help_text = build_parser().format_help()
    for command in COMMANDS:
        assert command in help_text


@pytest.mark.parametrize("command", ["draft", "embed"])
def test_openai_commands_are_not_pipeline_steps(command: str) -> None:
    # `lamp all` runs STEPS; draft and embed cost money and must never run by accident.
    assert command in COMMANDS
    assert command not in STEPS


@pytest.mark.parametrize("command", [c for c in COMMANDS if c not in RUNNERS])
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


def test_the_implemented_steps() -> None:
    assert set(IMPLEMENTED) == {"ingest", "normalize", "validate", "load", "build-bible-db"}


def test_all_runs_the_steps_in_order_and_skips_the_unbuilt_ones(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    ran: list[str] = []
    fake = {name: (lambda _root, name=name: ran.append(name)) for name in IMPLEMENTED}
    monkeypatch.setattr(cli, "IMPLEMENTED", fake)

    assert main(["all"], root=tmp_path) == 0

    assert ran == [s for s in STEPS if s in IMPLEMENTED]
    assert "skipping pack" in capsys.readouterr().out


def test_load_without_a_database_url_says_how_to_set_it(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert main(["load"], root=tmp_path) == 1
    assert "DATABASE_URL isn't set" in capsys.readouterr().err


def test_load_without_the_text_says_to_normalize_first(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://unused")
    assert main(["load"], root=tmp_path) == 1
    assert "lamp normalize" in capsys.readouterr().err


def test_build_bible_db_without_the_text_says_to_normalize_first(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = tmp_path / "pipeline"
    assert main(["build-bible-db"], root=root) == 1
    assert "lamp normalize" in capsys.readouterr().err
    assert not (tmp_path / "apps").exists()


def test_build_bible_db_writes_the_apps_bundled_bible(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = tmp_path / "pipeline"
    for text in sample_texts():
        write_bible(text, root / "out" / "bible" / f"{text.translation}.json")

    assert main(["build-bible-db"], root=root) == 0

    path = tmp_path / "apps" / "mobile" / "assets" / "bible.db"
    assert str(path) in capsys.readouterr().out
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    assert con.execute("SELECT count(DISTINCT translation_id) FROM verses").fetchone() == (3,)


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
            errata=[],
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
