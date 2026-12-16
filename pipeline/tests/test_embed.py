import json
from types import SimpleNamespace
from typing import cast
from unittest.mock import MagicMock

import psycopg
import pytest
from openai import OpenAI, OpenAIError

from lamp.embed import MODEL, EmbedError, embed_bsbs


def embedding_response(vector: list[float], tokens: int) -> SimpleNamespace:
    return SimpleNamespace(
        data=[SimpleNamespace(embedding=vector)],
        usage=SimpleNamespace(prompt_tokens=tokens),
    )


def test_full_reembed_replaces_existing_rows_once_after_embedding_all_batches(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("lamp.embed.BATCH_SIZE", 1)
    client = MagicMock()
    client.embeddings.create.side_effect = [
        embedding_response([0.1, 0.2], 3),
        embedding_response([0.3, 0.4], 5),
    ]
    conn = MagicMock()

    result = embed_bsbs(
        cast(psycopg.Connection, conn),
        cast(OpenAI, client),
        [("GEN.1.1", "first"), ("GEN.1.2", "second")],
    )

    assert result.rows == 2
    assert result.input_tokens == 8
    conn.execute.assert_called_once_with("DELETE FROM verse_embeddings")
    conn.transaction.assert_called_once()
    conn.cursor().__enter__().executemany.assert_called_once_with(
        "INSERT INTO verse_embeddings (osis, model, embedding) VALUES (%s, %s, %s)",
        [
            ("GEN.1.1", MODEL, json.dumps([0.1, 0.2])),
            ("GEN.1.2", MODEL, json.dumps([0.3, 0.4])),
        ],
    )


def test_incomplete_embedding_response_does_not_delete_existing_rows() -> None:
    client = MagicMock()
    client.embeddings.create.return_value = SimpleNamespace(
        data=[],
        usage=SimpleNamespace(prompt_tokens=3),
    )
    conn = MagicMock()

    with pytest.raises(EmbedError, match="different number"):
        embed_bsbs(
            cast(psycopg.Connection, conn),
            cast(OpenAI, client),
            [("GEN.1.1", "first")],
        )

    conn.transaction.assert_not_called()


def test_openai_api_error_preserves_usage_from_prior_batches(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("lamp.embed.BATCH_SIZE", 1)
    client = MagicMock()
    client.embeddings.create.side_effect = [
        embedding_response([0.1, 0.2], 7),
        OpenAIError("request failed"),
    ]

    with pytest.raises(EmbedError, match="OpenAI embedding request failed") as raised:
        embed_bsbs(
            cast(psycopg.Connection, MagicMock()),
            cast(OpenAI, client),
            [("GEN.1.1", "first"), ("GEN.1.2", "second")],
        )
    assert raised.value.input_tokens == 7


def test_database_failure_preserves_tokens_from_successful_embeddings() -> None:
    client = MagicMock()
    client.embeddings.create.return_value = embedding_response([0.1, 0.2], 7)
    conn = MagicMock()
    conn.execute.side_effect = psycopg.OperationalError("offline")

    with pytest.raises(EmbedError, match="Postgres embedding write failed") as raised:
        embed_bsbs(
            cast(psycopg.Connection, conn),
            cast(OpenAI, client),
            [("GEN.1.1", "first")],
        )
    assert raised.value.input_tokens == 7


def test_response_parse_failure_is_reported_with_accumulated_usage() -> None:
    client = MagicMock()
    client.embeddings.create.side_effect = ValueError("invalid response")

    with pytest.raises(EmbedError, match="response could not be parsed") as raised:
        embed_bsbs(
            cast(psycopg.Connection, MagicMock()),
            cast(OpenAI, client),
            [("GEN.1.1", "first")],
        )
    assert raised.value.input_tokens == 0
