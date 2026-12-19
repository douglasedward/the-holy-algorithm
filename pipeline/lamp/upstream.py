"""`lamp check-upstream`: has helloao or Zenodo changed a file we pinned?

The only code that talks to the upstream sources. A weekly workflow runs it; the pipeline
itself builds from the committed files (pipeline/sources/), so a change here never blocks
other work. Changed files are kept, so a re-pin starts from the bytes that were reviewed.
"""

import hashlib
import json
import urllib.request
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from http.client import HTTPException
from pathlib import Path

from lamp.ingest import Pinned

Fetch = Callable[[str], bytes]

TIMEOUT_SECONDS = 60


class UpstreamError(Exception):
    """A source couldn't be checked."""


@dataclass(frozen=True, slots=True)
class UpstreamChange:
    url: str
    pinned_sha256: str
    actual_sha256: str
    saved: Path


@dataclass(frozen=True, slots=True)
class UpstreamResult:
    changes: tuple[UpstreamChange, ...]
    failures: tuple[str, ...]
    """One line per source that couldn't be checked: `<url>: <reason>`."""


def http_get(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "lamp-pipeline"})
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        body: bytes = response.read()
        return body


def _wrong_format(source: Pinned, data: bytes) -> str | None:
    """What an error page served with a 200 isn't, or None for a plausible file."""
    if source.cache_name.endswith(".json"):
        try:
            json.loads(data)
        except ValueError:
            return "not JSON"
    elif not data.strip() or data.lstrip().startswith(b"<"):
        return "not CSV"
    return None


def check_upstream(
    sources: Iterable[Pinned], out_dir: Path, fetch: Fetch = http_get
) -> UpstreamResult:
    """Compare every source with its pin, saving the changed files under `out_dir`.

    One source failing never hides a change in another: both are reported. A saved file
    is only ever replaced by a newer change, because it may be under review and upstream
    may no longer serve it.
    """
    changes: list[UpstreamChange] = []
    failures: list[str] = []
    for source in sources:
        try:
            data = fetch(source.url)
        except (OSError, HTTPException) as error:
            failures.append(f"{source.url}: {error}")
            continue
        actual = hashlib.sha256(data).hexdigest()
        if actual == source.sha256:
            continue
        if problem := _wrong_format(source, data):
            failures.append(f"{source.url}: the response is {problem}")
            continue
        saved = out_dir / source.cache_name
        saved.parent.mkdir(parents=True, exist_ok=True)
        saved.write_bytes(data)
        changes.append(UpstreamChange(source.url, source.sha256, actual, saved))
    return UpstreamResult(tuple(changes), tuple(failures))


def issue_body(changes: Sequence[UpstreamChange]) -> str:
    """The GitHub issue the weekly workflow opens, in Markdown."""
    items = "\n".join(
        f"- {c.url}\n  - pinned: `{c.pinned_sha256}`\n  - now: `{c.actual_sha256}`" for c in changes
    )
    return (
        f"These pinned sources changed upstream:\n\n{items}\n\n"
        "CI keeps using the pinned text, so nothing is blocked. To take the update, follow "
        "pipeline/sources/README.md. helloao's caches can serve the old and the new file for "
        "about a day after a change.\n"
    )
