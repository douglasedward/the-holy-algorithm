"""The drafting model: one small interface, the OpenAI implementation, and its usage."""

from dataclasses import dataclass
from typing import Any, Protocol, TypeVar

from openai import OpenAI, OpenAIError
from openai.types.shared_params import Reasoning
from pydantic import BaseModel, ConfigDict, ValidationError

from lamp.draft import config
from lamp.draft.errors import DraftError


class _Output(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Pick(_Output):
    osis: str
    rationale: str


class MomentPicks(_Output):
    """A moment's verses, in feed order."""

    verses: list[Pick]


class DayPick(_Output):
    date: str
    osis: str
    rationale: str


class MonthPicks(_Output):
    """One verse per date of a month."""

    days: list[DayPick]


class NotePick(_Output):
    osis: str
    note: str
    rationale: str


class ContextPick(_Output):
    osis: str
    about: str
    did_you_know: str | None = None
    related_verses: list[str]
    rationale: str


class InputUsageDetails(_Output):
    model_config = ConfigDict(extra="ignore")
    cached_tokens: int = 0
    cache_write_tokens: int = 0


class OutputUsageDetails(_Output):
    model_config = ConfigDict(extra="ignore")
    reasoning_tokens: int = 0


class ResponseUsage(_Output):
    model_config = ConfigDict(extra="ignore")
    input_tokens: int
    input_tokens_details: InputUsageDetails = InputUsageDetails()
    output_tokens: int
    output_tokens_details: OutputUsageDetails = OutputUsageDetails()


@dataclass(frozen=True)
class Usage:
    input_tokens: int
    cached_tokens: int
    cache_write_tokens: int
    output_tokens: int
    reasoning_tokens: int

    @property
    def cost_usd(self) -> float:
        ordinary = self.input_tokens - self.cached_tokens - self.cache_write_tokens
        total = (
            ordinary * config.PRICE_INPUT
            + self.cached_tokens * config.PRICE_CACHED_INPUT
            + self.cache_write_tokens * config.PRICE_CACHE_WRITE
            + self.output_tokens * config.PRICE_OUTPUT  # reasoning is billed as output
        )
        return total / 1_000_000


Out = TypeVar("Out", bound=BaseModel)


def usage_from_response_usage(usage_data: dict[str, Any]) -> Usage:
    validated = ResponseUsage.model_validate(usage_data)
    return Usage(
        input_tokens=validated.input_tokens,
        cached_tokens=validated.input_tokens_details.cached_tokens,
        cache_write_tokens=validated.input_tokens_details.cache_write_tokens,
        output_tokens=validated.output_tokens,
        reasoning_tokens=validated.output_tokens_details.reasoning_tokens,
    )


class DraftModel(Protocol):
    @property
    def name(self) -> str: ...

    def parse(self, instructions: str, input: str, output: type[Out]) -> tuple[Out, Usage]:
        """Ask once; return the structured output and what it cost."""
        ...


class OpenAIDraftModel:
    """The Responses API with structured output. Nothing is stored on OpenAI's side."""

    def __init__(self, client: OpenAI, model: str = config.MODEL) -> None:
        self._client = client
        self._model = model

    @property
    def name(self) -> str:
        return self._model

    def parse(self, instructions: str, input: str, output: type[Out]) -> tuple[Out, Usage]:
        reasoning: Reasoning = {"effort": config.REASONING_EFFORT}
        try:
            raw_response = self._client.with_raw_response.responses.parse(
                model=self._model,
                instructions=instructions,
                input=input,
                text_format=output,
                reasoning=reasoning,
                store=False,
                timeout=config.TIMEOUT_SECONDS,
            )
            response = raw_response.parse()
        except (OpenAIError, ValidationError) as error:
            error_usage: Usage | None = None
            if "raw_response" in locals():
                try:
                    usage_data: dict[str, Any] | None = raw_response.http_response.json().get(
                        "usage"
                    )
                    if usage_data:
                        error_usage = usage_from_response_usage(usage_data)
                except (AttributeError, KeyError, TypeError, ValueError, ValidationError):
                    error_usage = None
            raise DraftError(f"the model request failed: {error}", error_usage) from error
        parsed = response.output_parsed
        response_usage = response.usage
        if response_usage is not None:
            model_usage = usage_from_response_usage(
                {
                    "input_tokens": response_usage.input_tokens,
                    "input_tokens_details": {
                        "cached_tokens": response_usage.input_tokens_details.cached_tokens or 0,
                        "cache_write_tokens": response_usage.input_tokens_details.cache_write_tokens
                        or 0,
                    },
                    "output_tokens": response_usage.output_tokens,
                    "output_tokens_details": {
                        "reasoning_tokens": response_usage.output_tokens_details.reasoning_tokens
                        or 0,
                    },
                }
            )
        else:
            model_usage = None
        if parsed is None:
            raise DraftError("the model returned no structured output (a refusal?)", model_usage)
        if response_usage is None:
            raise DraftError("the response has no usage")
        assert model_usage is not None
        return parsed, model_usage
