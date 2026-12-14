"""The upstream Bible texts: one pinned helloao file per translation.

Each file is pinned by the SHA-256 of its bytes, so a run is byte-reproducible and an
upstream change fails `lamp ingest` instead of slipping in. helloao's own `sha256` field in
available_translations.json is not the hash of complete.json, so we record our own. To take
an upstream update, review the new file, then update the pin here.
"""

from dataclasses import dataclass
from typing import Literal

Translation = Literal["BSB", "KJV", "WEB"]

HELLOAO_API = "https://bible.helloao.org/api"


@dataclass(frozen=True, slots=True)
class Source:
    translation: Translation
    helloao_id: str
    name: str
    sha256: str
    remaps: tuple[tuple[str, str], ...] = ()
    """Verses moved to KJV versification: (the source's OSIS ID, ours)."""
    omitted: frozenset[str] = frozenset()
    """Verses this translation omits. Pinned with the file, so a change fails the run."""

    @property
    def url(self) -> str:
        return f"{HELLOAO_API}/{self.helloao_id}/complete.json"


# Editions chosen in unit 3 (2026-12-14). KJV is eng_kjv, which keeps the LORD/Lord
# distinction (eng_cpb lowercases it). WEB is ENGWEBP, the 66-book edition.
#
# Every translation is keyed in KJV versification (31,102 verses). KJV omits nothing.
# BSB and WEB omit the verses listed; WEB numbers the Romans doxology 14:24-26, which
# KJV and BSB number 16:25-27, so it is moved (WEB's own footnote at 16:25 says the
# same).
SOURCES: tuple[Source, ...] = (
    Source(
        translation="BSB",
        helloao_id="BSB",
        name="Berean Standard Bible",
        sha256="77d03d7113a0cc0e2cf328a7d9fb95631cd42cb18decd867c3822badee15d1a6",
        omitted=frozenset(
            {
                "MAT.17.21",
                "MAT.18.11",
                "MAT.23.14",
                "MRK.7.16",
                "MRK.9.44",
                "MRK.9.46",
                "MRK.11.26",
                "MRK.15.28",
                "LUK.17.36",
                "LUK.23.17",
                "JHN.5.4",
                "ACT.8.37",
                "ACT.15.34",
                "ACT.24.7",
                "ACT.28.29",
                "ROM.16.24",
            }
        ),
    ),
    Source(
        translation="KJV",
        helloao_id="eng_kjv",
        name="King James Version",
        sha256="7dc43da7a0e93c66889ae78d3c5771d7e5731534c2bfe37c74c2c485136af262",
    ),
    Source(
        translation="WEB",
        helloao_id="ENGWEBP",
        name="World English Bible",
        sha256="43577d2d64ad722c04c0b5591e12cf5193c64a5b6dc13a28089ff797a16140d6",
        remaps=(
            ("ROM.14.24", "ROM.16.25"),
            ("ROM.14.25", "ROM.16.26"),
            ("ROM.14.26", "ROM.16.27"),
        ),
        omitted=frozenset({"LUK.17.36", "ACT.8.37", "ACT.15.34", "ACT.24.7"}),
    ),
)
