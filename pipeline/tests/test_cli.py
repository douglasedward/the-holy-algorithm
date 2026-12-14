from pathlib import Path

import pytest

from lamp.cli import COMMANDS, IMPLEMENTED, STEPS, build_parser, main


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


def test_ingest_and_normalize_are_implemented() -> None:
    assert set(IMPLEMENTED) == {"ingest", "normalize"}


def test_normalize_without_a_cache_says_to_ingest_first(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert main(["normalize"], root=tmp_path) == 1
    assert "lamp ingest" in capsys.readouterr().err
    assert not (tmp_path / "out").exists()
