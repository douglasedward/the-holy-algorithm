"""Write tests/fixtures/golden/PHP.4.*.json from pipeline output. Review the diff after."""

from pathlib import Path

from lamp.normalize import normalize_chapter
from tests.helloao_fixtures import raw_chapter
from tests.test_golden import CASES, GOLDEN


def main() -> None:
    GOLDEN.mkdir(exist_ok=True)
    for helloao_id, translation in CASES:
        chapter = normalize_chapter("PHP", raw_chapter(helloao_id, "PHP", 4))
        target = GOLDEN / f"PHP.4.{translation}.json"
        target.write_text(chapter.model_dump_json(indent=2) + "\n", "utf-8")
        print(f"wrote {target.relative_to(Path.cwd())}")


if __name__ == "__main__":
    main()
