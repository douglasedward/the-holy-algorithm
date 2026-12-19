"""The upstream sources: one pinned helloao file per translation, and the Holy Algorithm data.

Each file is pinned by the SHA-256 of its (uncompressed) bytes and committed under
pipeline/sources/, so a run is byte-reproducible and never depends on upstream. helloao's
own `sha256` field in available_translations.json is not the hash of complete.json, so we
record our own. To take an upstream update, follow pipeline/sources/README.md.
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
    errata: tuple[tuple[str, str, str], ...] = ()
    """Stray spaces to delete: (verse, the published snippet, the fixed snippet).

    A fix may only delete whitespace, and the snippet must occur exactly once in the
    verse, so an upstream change fails the run instead of being patched blindly.
    """

    @property
    def url(self) -> str:
        return f"{HELLOAO_API}/{self.helloao_id}/complete.json"

    @property
    def cache_name(self) -> str:
        return f"helloao/{self.helloao_id}.complete.json"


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
        # Stray spaces inside helloao's text pieces (unit 6a, 2026-12-14). Each fix was
        # checked against the publisher's own text (bereanbible.com/bsb.txt), which has
        # none of them. JHN.21.7's ". . . )" is left alone: the publisher has neither
        # the ellipsis nor the space, so it isn't a whitespace fix.
        errata=(
            ("GEN.37.35", "“No, ”", "“No,”"),
            ("LEV.7.9", "Likewise ,", "Likewise,"),
            ("NUM.24.11", "Therefore ,", "Therefore,"),
            ("JDG.8.26", "1 ,700", "1,700"),
            ("JDG.13.11", "am, ”", "am,”"),
            ("1SA.8.19", "Nevertheless ,", "Nevertheless,"),
            ("1SA.24.9", "you’ ?", "you’?"),
            ("2SA.5.7", "Nevertheless ,", "Nevertheless,"),
            ("2SA.23.16", "instead ,", "instead,"),
            ("2SA.24.4", "Nevertheless ,", "Nevertheless,"),
            ("1KI.4.15", "Solomon) ;", "Solomon);"),
            ("1KI.14.14", "Moreover ,", "Moreover,"),
            ("1KI.20.34", "you ,”", "you,”"),
            ("2KI.22.10", "Moreover ,", "Moreover,"),
            ("1CH.11.5", "Nevertheless ,", "Nevertheless,"),
            ("1CH.11.18", "instead ,", "instead,"),
            ("1CH.17.10", "Moreover ,", "Moreover,"),
            ("1CH.21.4", "Nevertheless ,", "Nevertheless,"),
            ("1CH.25.3", "Jeshaiah ,", "Jeshaiah,"),
            ("2CH.10.9", "us’ ?”", "us’?”"),
            ("2CH.18.6", "inquire? ”", "inquire?”"),
            ("2CH.23.18", "Moreover ,", "Moreover,"),
            ("2CH.32.11", "Assyria ?’", "Assyria?’"),
            ("2CH.32.12", "sacrifices’ ?", "sacrifices’?"),
            ("2CH.34.18", "Moreover ,", "Moreover,"),
            ("JOB.6.23", "ruthless’ ?", "ruthless’?"),
            ("JOB.8.18", "‘ I", "‘I"),
            ("PSA.66.10", "You ,", "You,"),
            ("JER.32.41", "Yes ,", "Yes,"),
            ("JER.37.19", "land’ ?", "land’?"),
            ("JER.48.14", "battle’ ?", "battle’?"),
            ("EZK.14.22", "Yet ,", "Yet,"),
            ("NAM.2.10", "Yes ,", "Yes,"),
            ("MAT.1.23", "( which", "(which"),
            ("MRK.3.17", "( whom", "(whom"),
            ("MRK.7.11", "God ),", "God),"),
            ("MRK.11.32", "men’ ...”", "men’...”"),
            ("MRK.15.42", "Sabbath ),", "Sabbath),"),
            ("LUK.9.33", "( He", "(He"),
            ("LUK.19.26", "‘ I", "‘I"),
            ("LUK.24.7", "again.’ ”", "again.’”"),
            ("JHN.6.1", "( that", "(that"),
            ("JHN.6.1", "Tiberias ).", "Tiberias)."),
            ("JHN.18.40", "( Now", "(Now"),
            ("JHN.18.40", "insurrectionist. )", "insurrectionist.)"),
            ("JHN.19.21", "Jews.’ ”", "Jews.’”"),
            ("JHN.20.16", "( which", "(which"),
            ("JHN.20.16", "“Teacher” ).", "“Teacher”)."),
            ("ACT.1.15", "( a", "(a"),
            ("ACT.1.15", "twenty )", "twenty)"),
            ("ACT.11.28", "( This", "(This"),
            ("ACT.13.1", "( who", "(who"),
            ("ACT.13.1", "tetrarch ),", "tetrarch),"),
            ("HEB.7.11", "( for", "(for"),
            ("HEB.7.19", "( for", "(for"),
            ("2PE.2.8", "heard )—", "heard)—"),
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
        sha256="33b5a7f837ed4fe2fa56f2f0579225b884c25d1483a1a43cacf6bdf64b9d5ba7",
        remaps=(
            ("ROM.14.24", "ROM.16.25"),
            ("ROM.14.25", "ROM.16.26"),
            ("ROM.14.26", "ROM.16.27"),
        ),
        omitted=frozenset({"LUK.17.36", "ACT.8.37", "ACT.15.34", "ACT.24.7"}),
    ),
)


# --- Holy Algorithm open data ----------------------------------------------------------

ZENODO_API = "https://zenodo.org/api"


@dataclass(frozen=True, slots=True)
class DataFile:
    """One file of a Zenodo record, pinned by the SHA-256 of its bytes."""

    record: str
    name: str
    sha256: str

    @property
    def url(self) -> str:
        return f"{ZENODO_API}/records/{self.record}/files/{self.name}/content"

    @property
    def cache_name(self) -> str:
        return f"zenodo/{self.record}/{self.name}"


@dataclass(frozen=True, slots=True)
class Dataset:
    """A pinned open dataset and the credit its license asks for."""

    id: str
    """Its key in the `datasets` table (lowercase, underscores)."""
    title: str
    creator: str
    homepage: str
    version: str
    doi: str
    license: str
    license_url: str
    credit: str
    """The credit line shown wherever the data is used (see ui-context.md)."""
    topics: DataFile
    topic_verses: DataFile
    verse_meanings: DataFile
    devotionals: DataFile

    @property
    def files(self) -> tuple[DataFile, ...]:
        return (self.topics, self.topic_verses, self.verse_meanings, self.devotionals)


_RECORD = "25138091"

# Holy Algorithm Bible Topic Index and Verse Notes, v1.0 (Zenodo, CC BY 4.0). Only the
# four CSV tables are used. Zenodo records are immutable, so a new upstream version is a
# new record: review it, then update the record and the pins here.
HOLY_ALGORITHM = Dataset(
    id="holy_algorithm",
    title="Holy Algorithm Bible Topic Index and Verse Notes",
    creator="Holy Algorithm",
    homepage="https://holyalgorithm.app",
    version="1.0",
    doi="10.5281/zenodo.25138091",
    license="CC BY 4.0",
    license_url="https://creativecommons.org/licenses/by/4.0/",
    credit="Topic data: Holy Algorithm (holyalgorithm.app), CC BY 4.0",
    topics=DataFile(
        _RECORD, "topics.csv", "bcf33817bcd0566bf1c68e4d8a95992f45de441940e32fe4dca144f30897018a"
    ),
    topic_verses=DataFile(
        _RECORD,
        "topic_verses.csv",
        "cc720b6982cc0b34932442ad339278542c56d0b195273b49ed08b46c85fb5996",
    ),
    verse_meanings=DataFile(
        _RECORD,
        "verse_meanings.csv",
        "07e5de114b42cdd5851967710f457935eef8ba11aa3769b87e29bca140ffe333",
    ),
    devotionals=DataFile(
        _RECORD,
        "devotionals.csv",
        "96d83d1ff939dfb09c0e7d30f40dca350fa1b92a9a2783cbaa7a82b48740b94e",
    ),
)
