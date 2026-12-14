"""verse_text: how helloao's verse pieces become one line of text.

helloao trims every piece and splits text at footnote markers and poetry lines, so the
spacing between pieces is inferred. These rules use placeholder words, not Bible text.
"""

from lamp.helloao import TextItem
from lamp.normalize import verse_text
from tests.helloao_fixtures import raw_verse, verse_block


def test_pieces_join_with_single_spaces() -> None:
    block = verse_block({"text": "alpha;", "poem": 1}, {"text": "beta.", "poem": 2})
    assert verse_text(block) == "alpha; beta."


def test_footnotes_line_breaks_and_inline_headings_are_dropped() -> None:
    block = verse_block("alpha", {"noteId": 3}, {"lineBreak": True}, {"heading": "Label"}, "beta")
    assert verse_text(block) == "alpha beta"


def test_no_space_before_closing_punctuation() -> None:
    for mark in ("?", ",", ".", ";", ":", "!", ")", "”", "’"):
        block = verse_block("alpha", {"noteId": 1}, f"{mark} beta")
        assert verse_text(block) == f"alpha{mark} beta", mark


def test_no_space_after_an_opening_quote_or_parenthesis() -> None:
    for mark in ("“", "‘", "("):
        assert verse_text(verse_block(f"alpha {mark}", "beta")) == f"alpha {mark}beta", mark


def test_an_em_dash_piece_attaches_to_the_word_before() -> None:
    assert verse_text(verse_block("alpha", "—", "beta")) == "alpha— beta"
    assert verse_text(verse_block("alpha", "—beta")) == "alpha—beta"


def test_a_spaced_em_dash_piece_keeps_its_spacing() -> None:
    assert verse_text(verse_block("alpha", "— beta")) == "alpha — beta"


def test_the_bracketed_quote_artifact_is_stripped() -> None:
    assert verse_text(verse_block("alpha beta.[’’]")) == "alpha beta."
    assert verse_text(verse_block("alpha beta.", "[’’]")) == "alpha beta."


def test_other_brackets_are_text_and_kept() -> None:
    assert verse_text(verse_block("alpha [beta] gamma")) == "alpha [beta] gamma"


def test_a_pilcrow_is_stripped() -> None:
    assert verse_text(verse_block("¶ Alpha beta.")) == "Alpha beta."
    assert verse_text(verse_block("alpha ¶beta")) == "alpha beta"


def test_matthew_6_34_bsb_loses_the_artifact_and_nothing_else() -> None:
    block = raw_verse("BSB", "MAT", 6, 34)
    (piece,) = [item.text for item in block.content if isinstance(item, TextItem)]
    assert "[’’]" in piece
    assert verse_text(block) == piece.replace("[’’]", "")


def test_kjv_pilcrows_are_stripped_from_genesis_1() -> None:
    block = raw_verse("eng_kjv", "GEN", 1, 6)
    piece = block.content[0]
    assert isinstance(piece, str)
    assert piece.startswith("¶ ")
    assert verse_text(block).startswith(piece.removeprefix("¶ "))
    assert "¶" not in verse_text(block)
