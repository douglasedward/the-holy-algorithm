import json
import sqlite3
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import MagicMock

import psycopg
import pytest

from lamp import cli
from lamp.bible import BibleText, Book, Chapter, SourceInfo, Verse, write_bible
from lamp.cli import ARG_RUNNERS, COMMANDS, IMPLEMENTED, RUNNERS, STEPS, build_parser, main
from lamp.embed import EmbedError
from lamp.ingest import cache_path
from lamp.pack import PackError, PackFile, PackVersion
from lamp.sources import HOLY_ALGORITHM, SOURCES
from lamp.upstream import UpstreamChange, UpstreamResult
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


def test_checking_bible_db_is_not_a_pipeline_step() -> None:
    # `all` rebuilds bible.db; the check is for CI, against the committed file.
    assert "check-bible-db" in COMMANDS
    assert "check-bible-db" not in STEPS


@pytest.mark.parametrize(
    "command", [c for c in COMMANDS if c not in RUNNERS and c not in ARG_RUNNERS]
)
def test_unimplemented_commands_fail_loudly(
    command: str, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert main([command], root=tmp_path) == 1
    assert "not implemented" in capsys.readouterr().err


def test_unknown_command_is_rejected() -> None:
    with pytest.raises(SystemExit) as exc:
        main(["publish-everything"])
    assert exc.value.code == 2


@pytest.mark.parametrize(
    ("args", "message"),
    [
        (["draft", "moments", "--month", "2"], "doesn't accept --month"),
        (["draft", "votd", "--moment", "anxious"], "doesn't accept --moment"),
    ],
)
def test_draft_rejects_incompatible_selectors(
    args: list[str],
    message: str,
    tmp_path: Path,
) -> None:
    with pytest.raises(cli.StepError, match=message):
        cli.run_draft(tmp_path, build_parser().parse_args(args))


def test_command_is_required() -> None:
    with pytest.raises(SystemExit) as exc:
        main([])
    assert exc.value.code == 2


def test_the_implemented_steps() -> None:
    assert set(IMPLEMENTED) == {
        "ingest",
        "normalize",
        "validate",
        "load",
        "build-bible-db",
        "pack",
    }


def test_pack_error_writes_a_machine_readable_report(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class BrokenConnection:
        def __enter__(self) -> "BrokenConnection":
            return self

        def __exit__(self, *_args: object) -> None:
            return None

    monkeypatch.setattr(cli, "database_url", lambda: "postgresql://test")
    monkeypatch.setattr(cli, "connect", lambda _url: BrokenConnection())
    monkeypatch.setattr(
        cli,
        "current_version",
        lambda _conn: (_ for _ in ()).throw(PackError("bad pack")),
    )

    with pytest.raises(cli.StepError, match="bad pack"):
        cli.run_pack(tmp_path)

    report = json.loads((tmp_path / "out" / "pack-report.json").read_text("utf-8"))
    assert report == {"ok": False, "error": "bad pack"}


def test_successful_pack_run_removes_a_stale_failure_report(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    report = tmp_path / "out" / "pack-report.json"
    report.parent.mkdir(parents=True)
    report.write_text('{"ok": false}\n', encoding="utf-8")

    class EmptyConnection:
        def __enter__(self) -> "EmptyConnection":
            return self

        def __exit__(self, *_args: object) -> None:
            return None

    monkeypatch.setattr(cli, "database_url", lambda: "postgresql://test")
    monkeypatch.setattr(cli, "connect", lambda _url: EmptyConnection())
    monkeypatch.setattr(cli, "current_version", lambda _conn: None)

    cli.run_pack(tmp_path)
    assert not report.exists()


def test_bundle_write_failure_is_reported(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class EmptyConnection:
        def __enter__(self) -> "EmptyConnection":
            return self

        def __exit__(self, *_args: object) -> None:
            return None

    pack = PackVersion(
        version=1,
        published_at=datetime(2026, 12, 15, tzinfo=UTC),
        files=[
            PackFile("moments", "u", "0" * 64, 2, "{}"),
        ],
    )
    monkeypatch.setattr(cli, "database_url", lambda: "postgresql://test")
    monkeypatch.setattr(cli, "connect", lambda _url: EmptyConnection())
    monkeypatch.setattr(cli, "current_version", lambda _conn: pack)
    monkeypatch.setattr(
        cli,
        "write_bundled_packs",
        lambda _pack, _out: (_ for _ in ()).throw(PermissionError("read-only")),
    )

    with pytest.raises(cli.StepError, match="read-only"):
        cli.run_pack(tmp_path)

    report = json.loads((tmp_path / "out" / "pack-report.json").read_text("utf-8"))
    assert report["ok"] is False
    assert "read-only" in report["error"]


def test_all_runs_every_step_in_order(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    ran: list[str] = []
    fake = {name: (lambda _root, name=name: ran.append(name)) for name in IMPLEMENTED}
    monkeypatch.setattr(cli, "IMPLEMENTED", fake)

    assert main(["all"], root=tmp_path) == 0

    assert ran == list(STEPS)
    assert "skipping" not in capsys.readouterr().out


def test_draft_needs_a_kind() -> None:
    with pytest.raises(SystemExit) as exc:
        main(["draft"])
    assert exc.value.code == 2
    with pytest.raises(SystemExit):
        main(["draft", "moments", "--moment", "sad"])
    with pytest.raises(SystemExit):
        main(["draft", "votd", "--month", "13"])


def test_draft_without_a_database_url_says_how_to_set_it(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert main(["draft", "moments"], root=tmp_path) == 1
    assert "DATABASE_URL isn't set" in capsys.readouterr().err
    report = json.loads((tmp_path / "out" / "draft-report.json").read_text("utf-8"))
    assert report["failed"]["__preflight__"][0].find("DATABASE_URL isn't set") >= 0


def test_draft_without_an_openai_key_says_where_to_add_it(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://unused")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    assert main(["draft", "votd"], root=tmp_path) == 1
    assert "OPENAI_API_KEY isn't set" in capsys.readouterr().err


def test_draft_without_the_dataset_says_to_validate_first(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://unused")
    monkeypatch.setenv("OPENAI_API_KEY", "unused")
    assert main(["draft", "moments"], root=tmp_path) == 1
    assert "lamp validate" in capsys.readouterr().err


def test_invalid_holy_algorithm_input_writes_a_draft_report(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://unused")
    monkeypatch.setenv("OPENAI_API_KEY", "unused")
    path = tmp_path / "out" / "holy_algorithm.json"
    path.parent.mkdir(parents=True)
    path.write_text("{bad", encoding="utf-8")

    assert main(["draft", "moments"], root=tmp_path) == 1
    report = json.loads((tmp_path / "out" / "draft-report.json").read_text("utf-8"))
    assert "__preflight__" in report["failed"]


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


def test_embed_without_an_openai_key_replaces_a_stale_success_report(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    report = tmp_path / "out" / "embed-report.json"
    report.parent.mkdir(parents=True)
    report.write_text('{"ok": true}\n', encoding="utf-8")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)

    with pytest.raises(cli.StepError, match="OPENAI_API_KEY"):
        cli.run_embed(tmp_path)

    result = json.loads(report.read_text("utf-8"))
    assert result["ok"] is False
    assert "OPENAI_API_KEY" in result["error"]


def test_embed_database_failure_replaces_a_stale_success_report(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    report = tmp_path / "out" / "embed-report.json"
    report.parent.mkdir(parents=True)
    report.write_text('{"ok": true}\n', encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setattr(cli, "read_texts", lambda _root: sample_texts())
    monkeypatch.setattr(cli, "database_url", lambda: "postgresql://test")
    monkeypatch.setattr(
        "lamp.cli.psycopg.connect",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(psycopg.OperationalError("offline")),
    )

    with pytest.raises(cli.StepError, match="Postgres write failed"):
        cli.run_embed(tmp_path)

    result = json.loads(report.read_text("utf-8"))
    assert result["ok"] is False
    assert result["error"] == "Postgres embedding write failed."


def test_embed_api_failure_replaces_a_stale_success_report(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    report = tmp_path / "out" / "embed-report.json"
    report.parent.mkdir(parents=True)
    report.write_text('{"ok": true}\n', encoding="utf-8")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setattr(cli, "read_texts", lambda _root: sample_texts())
    monkeypatch.setattr(cli, "database_url", lambda: "postgresql://test")
    monkeypatch.setattr("lamp.cli.psycopg.connect", lambda *_args, **_kwargs: MagicMock())

    def fail_embedding(*_args: object) -> None:
        raise EmbedError("OpenAI embedding request failed", input_tokens=27)

    monkeypatch.setattr("lamp.embed.embed_bsbs", fail_embedding)

    with pytest.raises(cli.StepError, match="OpenAI embedding request failed"):
        cli.run_embed(tmp_path)

    result = json.loads(report.read_text("utf-8"))
    assert result["ok"] is False
    assert result["error"] == "OpenAI embedding request failed"
    assert result["input_tokens"] == 27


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


def test_ingest_never_uses_the_network(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def refuse(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("ingest used the network")

    monkeypatch.setattr("socket.socket.connect", refuse)
    (tmp_path / "sources").symlink_to(cli.PIPELINE_DIR / "sources")

    assert main(["ingest"], root=tmp_path) == 0
    assert "3 Bible texts" in capsys.readouterr().out


CHANGE = UpstreamChange("https://example.com/a.json", "old", "new", Path("a.json"))


@pytest.mark.parametrize(
    ("changes", "failures", "exit_code"),
    [
        ((), (), 0),
        ((CHANGE,), (), 0),
        ((), ("https://example.com/b.json: down",), 1),
        ((CHANGE,), ("https://example.com/b.json: down",), 1),
    ],
)
def test_check_upstream_writes_the_issue_and_fails_only_when_it_could_not_check(
    changes: tuple[UpstreamChange, ...],
    failures: tuple[str, ...],
    exit_code: int,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    issue = tmp_path / "out" / "upstream-issue.md"
    issue.parent.mkdir()
    issue.write_text("from an earlier run")
    monkeypatch.setattr(
        cli, "check_upstream", lambda _sources, _out: UpstreamResult(changes, failures)
    )

    assert main(["check-upstream"], root=tmp_path) == exit_code

    if changes:
        assert CHANGE.url in issue.read_text()
    else:
        assert not issue.exists()
    err = capsys.readouterr().err
    assert all(failure in err for failure in failures)


def test_checking_upstream_is_not_a_pipeline_step() -> None:
    assert "check-upstream" in COMMANDS
    assert "check-upstream" not in STEPS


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
