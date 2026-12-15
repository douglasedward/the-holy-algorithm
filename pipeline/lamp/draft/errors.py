"""Kept apart from model.py so the other pipeline steps never import the OpenAI SDK."""


class DraftError(Exception):
    """A draft can't be made or written."""
