"""The helloao record models: strict, so an upstream format change fails loudly."""

import pytest
from pydantic import ValidationError

from lamp.helloao import NoteItem, SubtitleBlock, TextItem, VerseBlock
from tests.helloao_fixtures import HELLOAO_IDS, fixture, raw_verse


@pytest.mark.parametrize("helloao_id", HELLOAO_IDS)
def test_every_fixture_parses(helloao_id: str) -> None:
    complete = fixture(helloao_id)
    assert complete.translation.id == helloao_id
    assert [b.id for b in complete.books][:2] == ["GEN", "EXO"]


def test_verse_items_parse_into_their_kinds() -> None:
    verse = raw_verse("BSB", "PSA", 23, 1)
    descriptive = verse.content[0]
    assert isinstance(descriptive, TextItem)
    assert descriptive.descriptive


def test_a_subtitle_may_carry_a_footnote_marker() -> None:
    block = SubtitleBlock.model_validate(
        {"type": "hebrew_subtitle", "content": ["alpha", {"noteId": 19}]}
    )
    assert block.content[1] == NoteItem(noteId=19)


def test_an_unknown_verse_item_is_rejected() -> None:
    with pytest.raises(ValidationError):
        VerseBlock.model_validate(
            {"type": "verse", "number": 1, "content": [{"text": "x", "colour": "red"}]}
        )


def test_an_unknown_block_type_is_rejected() -> None:
    with pytest.raises(ValidationError):
        VerseBlock.model_validate({"type": "table", "number": 1, "content": []})
