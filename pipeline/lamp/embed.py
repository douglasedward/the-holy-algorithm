"""Embeddings for the BSB verse index, written into pgvector."""

import json
from dataclasses import dataclass

import psycopg
from openai import OpenAI, OpenAIError

MODEL = "text-embedding-3-small"
DIMENSIONS = 1536
BATCH_SIZE = 2048


@dataclass(frozen=True)
class EmbedResult:
    rows: int
    input_tokens: int


class EmbedError(Exception):
    """An embedding run that could not complete safely."""

    def __init__(self, message: str, *, input_tokens: int = 0) -> None:
        super().__init__(message)
        self.input_tokens = input_tokens


def embed_bsbs(
    conn: psycopg.Connection,
    client: OpenAI,
    bsb_verses: list[tuple[str, str]],
) -> EmbedResult:
    """Replace one model's verse embeddings atomically."""
    if not bsb_verses:
        raise EmbedError("no BSB verses to embed")
    input_tokens = 0
    vectors: list[tuple[str, list[float]]] = []
    try:
        for start in range(0, len(bsb_verses), BATCH_SIZE):
            batch = bsb_verses[start : start + BATCH_SIZE]
            response = client.embeddings.create(
                model=MODEL,
                input=[text for _, text in batch],
                dimensions=DIMENSIONS,
            )
            input_tokens += response.usage.prompt_tokens
            if len(response.data) != len(batch):
                raise EmbedError(
                    "OpenAI returned a different number of embeddings",
                    input_tokens=input_tokens,
                )
            vectors.extend(
                (osis, row.embedding) for (osis, _), row in zip(batch, response.data, strict=True)
            )
    except OpenAIError as error:
        raise EmbedError(
            "the OpenAI embedding request failed", input_tokens=input_tokens
        ) from error
    except ValueError as error:
        raise EmbedError(
            "the OpenAI embedding response could not be parsed",
            input_tokens=input_tokens,
        ) from error

    try:
        with conn.transaction():
            conn.execute("DELETE FROM verse_embeddings")
            with conn.cursor() as cur:
                cur.executemany(
                    "INSERT INTO verse_embeddings (osis, model, embedding) VALUES (%s, %s, %s)",
                    [(osis, MODEL, json.dumps(vector)) for osis, vector in vectors],
                )
    except psycopg.Error as error:
        raise EmbedError("Postgres embedding write failed", input_tokens=input_tokens) from error
    return EmbedResult(rows=len(vectors), input_tokens=input_tokens)
