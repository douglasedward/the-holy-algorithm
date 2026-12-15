"""The drafting model, its settings and its prices (decided 2026-12-15).

Prices are USD per 1M tokens at the Standard tier, from
https://developers.openai.com/api/docs/models/gpt-6.2-sol (checked 2026-12-15), for
prompts under 272K tokens. Update them with the model.
"""

from typing import Final

MODEL = "gpt-6.2-sol"
# Sol rejects `none`; `medium` is enough to weigh a few dozen candidates.
REASONING_EFFORT: Final = "medium"
TIMEOUT_SECONDS = 300.0

PRICE_INPUT = 2.00
PRICE_CACHED_INPUT = 0.10
PRICE_CACHE_WRITE = 2.50
PRICE_OUTPUT = 10.00

# A candidate covers at most this many verses: one feed screen, one daily reading.
MAX_VERSES = 3

# Attempts per group: the first, plus one retry that is told what was wrong.
ATTEMPTS = 2
