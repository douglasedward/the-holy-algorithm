import pytest

from lamp.cli import COMMANDS, STEPS, build_parser, main


def test_every_command_is_registered() -> None:
    help_text = build_parser().format_help()
    for command in COMMANDS:
        assert command in help_text


def test_draft_is_not_a_pipeline_step() -> None:
    # `lamp all` runs STEPS; draft costs money and must never run by accident.
    assert "draft" not in STEPS


@pytest.mark.parametrize("command", COMMANDS)
def test_unimplemented_commands_fail_loudly(
    command: str, capsys: pytest.CaptureFixture[str]
) -> None:
    assert main([command]) == 1
    assert "not implemented" in capsys.readouterr().err


def test_unknown_command_is_rejected() -> None:
    with pytest.raises(SystemExit) as exc:
        main(["publish-everything"])
    assert exc.value.code == 2


def test_command_is_required() -> None:
    with pytest.raises(SystemExit) as exc:
        main([])
    assert exc.value.code == 2
