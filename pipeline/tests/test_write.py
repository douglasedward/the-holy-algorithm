"""write_bible: the normalized output is byte-reproducible and round-trips."""

from pathlib import Path

from lamp.bible import BibleText, Book, Chapter, SourceInfo, Verse, read_bible, write_bible


def sample() -> BibleText:
    return BibleText(
        translation="BSB",
        name="Test",
        source=SourceInfo(provider="helloao", id="BSB", url="u", sha256="s"),
        remaps=[],
        errata=[],
        books=[
            Book(
                id="PSA",
                name="Psalm",
                chapters=[
                    Chapter(
                        osis="PSA.3",
                        superscription="alpha’s title",
                        verses=[
                            Verse(osis="PSA.3.1", text="beta “gamma”"),
                            Verse(osis="PSA.3.2", omitted=True),
                        ],
                    )
                ],
            )
        ],
    )


def test_writing_twice_gives_identical_bytes(tmp_path: Path) -> None:
    write_bible(sample(), tmp_path / "a.json")
    write_bible(sample(), tmp_path / "b.json")
    assert (tmp_path / "a.json").read_bytes() == (tmp_path / "b.json").read_bytes()


def test_output_round_trips(tmp_path: Path) -> None:
    write_bible(sample(), tmp_path / "out.json")
    assert read_bible(tmp_path / "out.json") == sample()


def test_output_is_utf8_without_escapes(tmp_path: Path) -> None:
    write_bible(sample(), tmp_path / "out.json")
    raw = (tmp_path / "out.json").read_text("utf-8")
    assert "alpha’s title" in raw
    assert raw.endswith("\n")
