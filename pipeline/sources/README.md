# Pinned sources

The exact upstream files the pipeline builds from. `lamp ingest` unpacks them into
`.cache/` and checks each one against its SHA-256 in `lamp/sources.py`, which covers the
uncompressed bytes. Nothing here is edited by hand.

| File | Upstream | License |
| --- | --- | --- |
| `helloao/BSB.complete.json.gz` | https://bible.helloao.org/api/BSB/complete.json | Public domain |
| `helloao/eng_kjv.complete.json.gz` | https://bible.helloao.org/api/eng_kjv/complete.json | Public domain |
| `helloao/ENGWEBP.complete.json.gz` | https://bible.helloao.org/api/ENGWEBP/complete.json | Public domain |
| `zenodo/25138091/topics.csv` | https://zenodo.org/api/records/25138091/files/topics.csv/content | CC BY 4.0 |
| `zenodo/25138091/topic_verses.csv` | https://zenodo.org/api/records/25138091/files/topic_verses.csv/content | CC BY 4.0 |
| `zenodo/25138091/verse_meanings.csv` | https://zenodo.org/api/records/25138091/files/verse_meanings.csv/content | CC BY 4.0 |
| `zenodo/25138091/devotionals.csv` | https://zenodo.org/api/records/25138091/files/devotionals.csv/content | CC BY 4.0 |

Topic data: Holy Algorithm (holyalgorithm.app), CC BY 4.0,
DOI [10.5281/zenodo.25138091](https://doi.org/10.5281/zenodo.25138091).

## Taking an upstream update

A weekly workflow opens an issue when one of these files changes upstream. CI keeps using
the files here until the new text is reviewed. From `pipeline/`:

1. Run `uv run lamp check-upstream`. It saves each changed file under
   `.cache/upstream/`.
2. Review the saved file against the old one.
3. Replace the committed file, for example:
   `gzip -9 -n -c .cache/upstream/helloao/BSB.complete.json > sources/helloao/BSB.complete.json.gz`
4. Update its SHA-256 in `lamp/sources.py`.
5. Run `uv run --env-file .env lamp all`, which also rebuilds
   `apps/mobile/assets/bible.db`.
6. Commit the source file, the pin and `bible.db` together.
