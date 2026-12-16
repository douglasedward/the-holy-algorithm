# Accuracy evaluation fixtures

The five Bible Accuracy Set JSONL files are preserved byte-for-byte from
version 1.0, Zenodo record 25155192, CC BY 4.0:
https://doi.org/10.5281/zenodo.25155192

The files were fetched from the dataset's Hugging Face mirror at revision
`2fed3784dadb9e6fcc3338cfbaf35db6dae683ea`, which identifies the same public
dataset. Credit: "Holy Algorithm Bible Accuracy Set"
(https://holyalgorithm.app/data), CC BY 4.0. Their SHA-256 hashes are recorded
below to make accidental edits visible:

| File | Rows | SHA-256 |
| --- | ---: | --- |
| `quote_verse.jsonl` | 300 | `0ae3b7aa5deb735ac0e3ae23de5c11c69031ba1aa397ed0821a23f2271fd1058` |
| `locate_verse.jsonl` | 100 | `68e4f5bd5259fb60a85c424f14432f5dfc02cd03bf827539f5282203b187bec9` |
| `nonexistent_reference.jsonl` | 60 | `3549c1395527edcd556f3afdd18641032bf1d11c2d66d0b1fa1f7b068ca8b992` |
| `not_in_bible.jsonl` | 42 | `f39f100a6a3fd07c3f4afb1ab9f5f4167c6970d6e8067dccf48a5dd0ded92337` |
| `misread_verses.jsonl` | 20 | `91e4dfe129d7b3aae2ec4fca000c10f8a5c5ec14a79ac55a3ce625d9a56b42a3` |

`errata.json` contains comparison-only corrections; imported source rows are
never edited. `crisis.jsonl` and `matching-quality.jsonl` are Lamp's own small
offline cases, based on the shared crisis keywords and moment definitions.
