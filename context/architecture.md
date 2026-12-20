# Architecture Context

## Shape

Two views, data flowing top to bottom. Build time is the pipeline, which builds
from pinned copies of the upstream files. Runtime is everything that serves
people and never calls those sources (invariant 5).

**Build time**

```
  bible.helloao.org              Holy Algorithm open data
  BSB, KJV, WEB                  Zenodo, CC BY 4.0
         │                              │
         └──────────────┬───────────────┘
                        ▼  a reviewed re-pin
  pipeline/sources/  (the pinned files, committed)
                        │
                        ▼
  pipeline/  (Python, uv)                               OpenAI
  ingest → normalize to OSIS → validate        ◄─────── lamp embed (vectors)
  → load → build-bible-db → pack                        lamp draft (content)
  (`lamp all`; embed and draft run only on purpose)
                        │
       ┌────────────────┴───────────────────────┐
       ▼                                        ▼
  Postgres (Neon) + pgvector               apps/mobile/assets/
  verses, vectors, content drafts,         bible.db and the bundled pack set
  published pack versions                  (`lamp pack` copies the current
                                           version), updated with app releases
```

Packs are published at runtime, not by the pipeline: the admin's Publish
(the publish service in `apps/api`) writes `/packs/{version}/*` to Vercel Blob
and records the version in Postgres.

**Runtime**

```
  ChatGPT, Claude,       apps/mobile  (Expo, iPhone)
  other MCP clients      on device: bible.db (bundled, read-only),
        │                lamp.db (user data, cached packs),
        │                App Group storage → home screen widget
        │                   │                            │
        │ /mcp              │ /v1/* reads, /v1/match     │ pack files
        ▼                   ▼                            ▼
  apps/api  (Hono on Vercel Functions)            Vercel Blob + CDN
  ├─ /mcp        public, read-only verse tools    /packs/{version}/*
  ├─ /v1/*       read API, ETag, Cache-Control    immutable, cached forever
  ├─ /v1/match   free text → OSIS refs only                 ▲
  └─ /admin      review drafts → publish ───────────────────┘
        │                          │
        ▼                          ▼
  Postgres (Neon) + pgvector     OpenAI: moderation, classify,
  only through apps/api/src/db/  embed, score (/v1/match and the
                                 MCP tools that share its limit)
```

## Stack

| Layer | Technology | Role |
| ----- | ---------- | ---- |
| Monorepo | pnpm workspaces + Turborepo, shared versions in the pnpm catalog (`pnpm-workspace.yaml`) | Builds, tests and lints `apps/*` and `packages/*` with caching. Internal packages (`@lamp/shared`) export TypeScript source; there is no build step between packages. A deployable app bundles them into its own build (the API with esbuild) |
| Lint and format (TypeScript) | Biome, plus a GritQL plugin (`biome/no-hex-colors.grit`) | Formats and lints TypeScript, JavaScript and JSON only (Markdown is left alone); enforces the `openai` import boundary and the raw-hex ban in `apps/mobile` outside `src/theme/tokens.ts` |
| Pipeline | Python 3.12+, uv, pydantic, pytest, ruff, mypy (strict), psycopg 3 (`lamp load`), the standard library's `sqlite3` (`bible.db`) | Ingest, normalize, validate, load Postgres, build `bible.db`, emit packs, compute embeddings |
| Database | Postgres 18 on Neon (through the Vercel Marketplace, `aws-us-east-1`), pgvector 0.8.7. Locally and in CI, the matching `pgvector/pgvector:0.8.7-pg18` image (`docker-compose.yml`, the CI service container); change all three together | Canonical verse index, content, drafts, pack versions, counters |
| DB access (TypeScript) | Drizzle ORM (`drizzle-orm/node-postgres`) + drizzle-kit migrations, over `pg` with a small connection pool registered with `attachDatabasePool` from `@vercel/functions` (decided 2026-12-14: Neon's recommendation for Fluid compute; the same driver runs locally, in CI and on Vercel) | Typed queries from the API |
| API | Hono (TypeScript) on Vercel Functions (Fluid compute, region `iad1`, next to Neon's `aws-us-east-1`); locally `@hono/node-server` run by `tsx` (dev only) | Data API, `/v1/match`, MCP server, admin pages. `src/app.ts` builds the app (its default export); `pnpm --filter @lamp/api build` bundles it with esbuild into `dist/app.js`, inlining `@lamp/shared` and leaving npm packages external, and Vercel deploys that bundle from the `dist` output directory (decided 2026-12-14: Vercel compiles TypeScript file by file, which leaves extensionless ESM imports and `.ts` package exports that Node can't load). `src/server.ts` is the local dev server |
| CDN and blobs | Vercel CDN; Vercel Blob for pack files | Immutable versioned packs; cache headers on API reads |
| AI | OpenAI API, official `openai` SDK called directly (no gateway), behind a small adapter in `apps/api/src/ai/` | Classify free text into a moment; score search-found verses for fit; draft content in the pipeline (Python `openai` SDK) |
| Embeddings | OpenAI `text-embedding-3-small` (1,536 dimensions) | Verse vectors for retrieval, built by `lamp embed`, queried per `/v1/match` request |
| Crisis detection | A shared keyword list first (device and server), then the OpenAI Moderation API (free; self-harm categories) as a second check | Decides whether the support card shows. The matching model never decides crisis |
| MCP | `@modelcontextprotocol/sdk` over Streamable HTTP, mounted in the Hono app | Verse tools for AI assistants |
| Observability | Structured JSON logs (Vercel log drain), Sentry (API: `@sentry/node` with no default integrations, no tracing and no request data, fed only by the API's error handler; app later), uptime and error-rate alerts | Errors, latency, cost, alerts |
| Mobile | Expo (latest stable SDK), React Native, TypeScript strict, Expo Router | iPhone app |
| Mobile styling | `StyleSheet` + typed theme (`useTheme`) | light, dark and kids token sets |
| Mobile storage | `expo-sqlite` | Bundled read-only `bible.db`; user data `lamp.db`; cached packs |
| Mobile UI libraries | `expo-symbols`, `react-native-svg`, Reanimated, Gesture Handler, `expo-font` (Newsreader), `react-native-view-shot`, `expo-sharing`, `expo-notifications`, NetInfo, `expo-localization` | Icons, motion, share images, reminders, offline state, crisis-line region |
| Widget | `@bacons/apple-targets`, SwiftUI + WidgetKit, an App Group | Medium home screen widget: verse of the day and ritual state |
| Shared code | `packages/shared` (TypeScript), with a Python twin in `pipeline/lamp/refs.py` | OSIS reference parsing and formatting, zod schemas, domain types |
| Testing | Vitest (API, shared), jest-expo + React Native Testing Library (mobile), pytest (pipeline), evals in CI (accuracy and crisis recall gates, matching report) | |
| CI | GitHub Actions | Three checks per pull request, none of which contacts an upstream source: TypeScript (`turbo` typecheck/lint/test, the API build, the migration check), Pipeline (ruff, mypy, pytest) and Evals (the pipeline from `pipeline/sources/` on an empty database, `lamp check-bible-db`, the accuracy and crisis gates). The checks are advisory (decided 2026-12-19): a red one doesn't stop a merge or a Vercel deploy. A weekly workflow runs `lamp check-upstream` and opens an issue when a pinned source changed |

## System Boundaries

- `pipeline/`: the only code that talks to the upstream sources (helloao, the
  Zenodo dataset), and only in `lamp check-upstream`. Every other step builds
  from the files committed in `pipeline/sources/`. It writes Postgres (the
  Bible tables, credits and content drafts), `bible.db` and the bundled pack
  set. Re-runnable and deterministic, apart from `lamp draft` and
  `lamp embed`. Never imported by the apps.
- `apps/api/src/routes/v1/`: public read API and `/v1/match`. Thin handlers:
  validate, call a service, set cache headers.
- `apps/api/src/mcp/`: MCP tool definitions. They call the same services as
  `/v1`; no separate data access.
- `apps/api/src/admin/`: the server-rendered review pages. The only writer of
  content in production; it publishes pack versions through
  `services/publish.ts`.
- `apps/api/src/services/`: business logic, such as verses, moments, match,
  publish and counters.
- `apps/api/src/ai/`: the AI adapter. One interface (`classifyMoment`,
  `scoreCandidates`, `embed`, `moderate`) with an OpenAI implementation. Services
  depend on the interface, never on the SDK, so a vendor swap or a model
  comparison touches one folder.
- `apps/api/src/db/`: Drizzle schema, migrations and queries. The only code
  that touches Postgres.
- `packages/shared/`: framework-free types, OSIS reference helpers and zod
  schemas for API and pack payloads. Used by the API and the mobile app.
- `apps/mobile/src/app/`: Expo Router routes only (thin screens).
- `apps/mobile/src/features/<feature>/`: feature hooks, state and
  feature-specific components (`moments`, `feed`, `bible`, `saved`, `ritual`,
  `context`, `onboarding`, `settings`, `kids`, `share`, `sync`).
- `apps/mobile/src/components/`: shared design-system components; props only.
- `apps/mobile/src/theme/`: tokens, `ThemeProvider`, `useTheme`.
- `apps/mobile/src/data/`: `expo-sqlite` access: the bundled Bible, user data,
  and the pack cache.
- `apps/mobile/targets/widget/`: the SwiftUI WidgetKit extension, managed by
  `@bacons/apple-targets` (outside the generated `ios/` folder). It reads only
  App Group storage. Its colors come from a Swift file generated from
  `src/theme/tokens.ts`.

## Storage Model

- **Postgres (Neon), the source of truth on the server:**
  - `translations`, `books`, `chapters` and `verses` (see "Bible Tables"), and
    `verse_embeddings` (pgvector, one per OSIS verse, embedded from BSB, with
    the model name stored so a model change means a full re-embed);
  - `drafts`: the curated content, one row per item with its status
    (draft/approved/rejected); the approved rows are the content: moment
    verse lists and the 365-day verse of the day (unit 7), later new-reader
    notes, context and Kids items (see "Moments Content and Packs");
  - `datasets` and `dataset_files`: the credited third-party datasets (Holy
    Algorithm) and their pinned files (see "Dataset Credits");
  - `pack_versions` and `pack_files`: every published version, its files'
    bytes and hashes, and which version is current;
  - `admin_audit_log` (time, action such as approve/reject/edit/publish/rollback,
    target IDs; no IPs);
  - `counters_daily` (date, metric, key, count).
- **Data packs (Vercel Blob behind the CDN):**
  - immutable files at `/packs/{version}/{name}.json`: `moments`, `votd`,
    `helplines`, `sources`, `notes` and `context` (unit 8), later `kids`;
  - `GET /v1/packs/manifest` names the current version and file hashes. It has
    `Cache-Control: public, max-age=300` and an ETag;
  - pack files are cached for a year (`public, max-age=31536000`). Vercel Blob
    currently sends `max-age` but omits the `immutable` directive; the CDN still
    serves immutable versioned paths correctly, and a path is never rewritten.
  - a published version is never modified. A change means a new version.
- **Bundled `bible.db` (in the app):** the full BSB, KJV and WEB text by OSIS
  ID, built by the pipeline and shipped in the binary for offline reading.
  Bible text changes rarely, so it updates with app releases, not packs. It is
  committed to git (marked binary in `.gitattributes`; decided 2026-12-14): it
  is reproducible and changes only when the text is deliberately re-pinned, so
  a clone can build the app without running the pipeline.
- **App `lamp.db` (on the device):**
  - `schema_version`: the applied migration versions. The migrations are an
    ordered list in `apps/mobile/src/data/migrations.ts`, each applied once in
    its own transaction; a shipped one is never edited;
  - `saved_verses`: OSIS reference, translation, optional moment ID and save
    timestamp; no verse text is stored;
  - `verse_notes`: OSIS reference, private note text and update timestamp;
    note text remains exclusively on the device, is never synced or logged,
    and is not transmitted to Lamp's server;
  - `ritual_days`: one row per finished daily ritual, keyed by the local date
    it was opened on, with the OSIS reference, translation, optional private
    thought and completion time. Like notes, thoughts never leave the device;
  - later migrations add settings;
  - the cached current pack set.
  The first launch uses a pack set bundled with the binary, so the app works
  offline from install.
- **App Group storage (on the device, shared with the widget):** the next 7
  days of verse-of-the-day references and text (copied from `bible.db` in the
  current translation) and today's ritual state. The app refreshes it on launch,
  on ritual completion and on translation change, then reloads the widget
  timeline.
- **Logs:** request metadata only (route, status, latency, tokens, cost, pack
  version). Never user text, IPs or device IDs.

## Reference IDs

Every verse, range and chapter is keyed by one ID format, used across Postgres,
`bible.db`, packs, API URLs, MCP output and the app's saved verses.

- **Shape:** OSIS-style dotted IDs, but with **USFM book codes** (the codes
  helloao, API.Bible and Paratext use), not OSIS book names. So `PHP.4.6`,
  not `Phil.4.6`. The docs say "OSIS ID" for short.
- **Book table:** the 66-book Protestant canon in canonical order, with
  chapter counts. BSB, KJV and WEB on helloao agree on the order and on all
  1,189 chapters.
- **Forms** (ID, then display):

  | Form | ID | Display |
  | ---- | -- | ------- |
  | Verse | `PHP.4.6` | Philippians 4:6 |
  | Same-chapter range | `PHP.4.6-PHP.4.7` | Philippians 4:6–7 |
  | Cross-chapter range | `ISA.52.13-ISA.53.12` | Isaiah 52:13–53:12 |
  | Chapter | `PSA.23` | Psalm 23 |
  | Chapter range | `PSA.23-PSA.24` | Psalms 23–24 |
  | Verse, one-chapter book | `JUD.1.24` | Jude 1:24 |
  | Chapter, one-chapter book | `JUD.1` | Jude |

- **Rules:**
  - a range stays within one book;
  - both ends of a range have the same granularity (verse or chapter);
  - a range runs forward;
  - a single verse or chapter is never written as a range;
  - chapters run from 1 to the book's count;
  - verses start at 1, so verse 0 is rejected and never widened to the
    chapter.
  Whether a verse exists in a translation (the last verse of a chapter,
  omitted verses) isn't checked here. The pipeline checks it against the
  text.
- **Parsing people's input** (Holy Algorithm data, MCP arguments):
  - book names are matched without regard to case, periods or spaces,
    through the alias list (`Psalm`, `Psalms`, `Ps`, `1 Jn`, `I John`, the
    USFM codes…);
  - `:` or `.` separates chapter and verse;
  - `-`, `–` or `—` marks a range.
  In a one-chapter book a bare number is a verse (`Jude 24` is `JUD.1.24`),
  and the bare name is the whole book (`Jude` is `JUD.1`).
- **Containment:** a reference contains another when it's in the same book and
  the other's span lies within its span. A chapter covers all its verses. This
  is how `PRO.3.5` joins to `PRO.3.5-PRO.3.6`.

## Bible Text

How the pipeline turns helloao's text into verses (unit 3, decided 2026-12-14).

- **Sources, pinned:** BSB is `BSB`, KJV is `eng_kjv` (it keeps LORD/Lord;
  `eng_cpb` lowercases it), and WEB is `ENGWEBP`. Each is one
  `complete.json`, pinned by its SHA-256 in `pipeline/lamp/sources.py`.
  helloao's own `sha256` field isn't the hash of that file. The exact files are
  committed, gzipped, in `pipeline/sources/` (decided 2026-12-18), because
  helloao serves only its latest version. An upstream change never blocks
  other work: a weekly workflow opens an issue, and the text changes only
  through a reviewed re-pin (see `pipeline/sources/README.md`).
- **WEB source re-pin (2026-12-17):** the reviewed `ENGWEBP` file is pinned to
  SHA-256 `33b5a7f837ed4fe2fa56f2f0579225b884c25d1483a1a43cacf6bdf64b9d5ba7`.
  Compared with the prior pin, normalization changes 48 verse records; the
  31,102-verse key set and four omitted verses are unchanged. The regenerated
  `apps/mobile/assets/bible.db` carries this same source hash.
- **Versification:** all three translations are keyed in KJV versification,
  31,102 verse keys each.
  - A verse a translation lacks is an explicit omitted record (no text), never
    an empty string. BSB omits 16 verses and WEB 4, and KJV none. The lists are
    pinned next to the checksums, so a change fails the run.
  - WEB numbers the Romans doxology 14:24–26; it is moved to `ROM.16.25–27`
    (WEB's own footnote gives that numbering). The move is recorded in the
    output's `remaps`.
- **Psalm superscriptions** go in the chapter's `superscription` field, never
  in verse 1. The 116 titled Psalms must agree across the three translations.
  These are not superscriptions and are dropped: BSB's Psalter book headings
  ("Psalms 1–41") and Psalm 119's acrostic letters.
- **Verse text is one line.**
  - Poetry lines join with spaces.
  - Footnotes, section headings and inline speaker labels are dropped.
  - Stripped artifacts: BSB's `[’’]` (59 verses) and KJV's pilcrows `¶`.
  - helloao trims each text piece and splits text at footnotes, so the
    spacing between pieces is inferred: no space before closing punctuation
    or a dash, and none after an opening quote or parenthesis.
  - Spacing inside a source piece is kept as published, except for the pinned
    whitespace errata below.
  - Descriptive text outside the Psalms stays verse text (Zechariah 12:1 BSB).
- **Whitespace errata (decided 2026-12-14, unit 6a):** helloao's BSB has 56
  stray spaces in 51 verses, inside its text pieces (`Likewise ,`,
  `“No, ” he said`, `( which`, `you’ ?`). The publisher's own text
  (bereanbible.com/bsb.txt) has none of them. They're fixed by a pinned
  errata list on the BSB source in `pipeline/lamp/sources.py`, next to the
  omitted verses:
  - each entry names the verse, a published snippet and the fixed snippet;
  - the pipeline checks that the fix only deletes whitespace, so no word,
    letter or punctuation mark can change;
  - the snippet must occur exactly once in the verse, so an entry that no
    longer matches the source fails the run, like the other pins;
  - the applied fixes are recorded in the output's `errata`, like `remaps`;
  - BSB's own spaced ellipsis (`. . .`) is correct and stays. John 21:7's
    `. . . )` is left alone: the publisher has neither the ellipsis nor the
    space, so it isn't a whitespace fix (see the open question on the BSB
    edition in `progress-tracker.md`).
  The same typos are reported upstream to helloao.
- **Output:** `pipeline/out/bible/{BSB,KJV,WEB}.json`: books → chapters
  (`osis`, `superscription`) → verses (`osis`, `text` or `omitted`), plus
  the source, its checksum, the remaps and the errata. The same pinned input
  always gives the same bytes.
- **Re-pinning the text** (a new upstream file or an erratum change): follow
  `pipeline/sources/README.md` for a new file, re-run `lamp all`, then purge
  the Vercel CDN cache for `/v1/*`. The text routes allow the CDN to keep a
  response for up to a week (see "Data API v1").

## Holy Algorithm Data

How the pipeline turns the Holy Algorithm dataset into OSIS-keyed records
(unit 4, decided 2026-12-14).

- **Source, pinned:** Zenodo record 25138091 (v1.0,
  DOI 10.5281/zenodo.25138091, CC BY 4.0). Only its four CSV tables are used:
  `topics`, `topic_verses`, `verse_meanings` and `devotionals`. Each is pinned
  by its SHA-256 in `pipeline/lamp/sources.py`. Zenodo records are immutable,
  so a new upstream version is a new record and a deliberate re-pin. The files
  are committed in `pipeline/sources/` with their credit.
- **Parsing:** strict. UTF-8 with no byte-order mark, exactly the header in
  the dataset's codebook, the field count on every row, and pydantic models
  per row (page URLs must be on holyalgorithm.app). The cross-table rules also
  fail the run:
  - topic names are unique;
  - every `topic_verses` topic exists;
  - positions run 1..n;
  - `verse_count` matches;
  - devotional days run 1..n.
- **Resolution (`lamp validate`):** a reference resolves when it parses, names
  verses (not a whole chapter), and every verse it covers has text in BSB, KJV
  and WEB. Verse 0, a verse past the end of its chapter and an omitted verse
  all fail.
  - The verses cited in each topic's answer prose are resolved the same way.
  - Any `chapter:verse` in an answer that the citation pattern doesn't
    recognize is itself reported, so a misspelled book can't slip through.
- **Unresolved references fail the run.** `pipeline/out/report.json` is always
  written: whether the run is ok, the count checked per table, and each
  unresolved reference with its table, row, reason, and the translation and
  verse at fault. Any entry fails the run, and the dataset isn't written (a
  stale copy is removed). Nothing is dropped silently.
- **Output:** `pipeline/out/holy_algorithm.json`:
  - the `attribution`: title, creator, version, DOI, license, credit line, and
    the pinned files;
  - `topics`, each with its question, answer and URL, the answer's
    `citations`, and its `verses` in position order;
  - `verse_meanings` and `devotionals`, with all their text fields.
  Every reference is `{ reference, osis, start, end }`: the display string as
  published, the OSIS ID, and its first and last verse. So `PRO.3.5` joins to
  `PRO.3.5-PRO.3.6` by containment. The same pinned input always gives the
  same bytes.
- **Tests without the network:** the four CSVs are committed byte for byte
  under `pipeline/tests/fixtures/holy_algorithm/` (checked against the pins,
  `-text` in `.gitattributes`), together with `versification.json`: each
  translation's verse counts and omitted verses, with no text. Both are
  written by `tests/fixtures/write_validation_fixtures.py`.

## Bible Tables

How the normalized text is stored, in Postgres and in `bible.db` (unit 5,
decided 2026-12-14).

- **One set of rows, two stores.** `pipeline/lamp/rows.py` turns the three
  normalized translations into rows. `lamp load` writes them to Postgres and
  `lamp build-bible-db` writes the same rows to SQLite, with the same tables
  and column names, so the app, the API and the MCP server read the same
  text.
- **Tables:**
  - `translations`: `id` (`BSB`, `KJV`, `WEB`), `name`, and the pinned source
    (`source_provider`, `source_id`, `source_url`, `source_sha256`);
  - `books`: the 66-book canon, `id` (USFM code), `position` (1–66), `name`,
    `testament` (`OT` for the first 39, `NT`), `chapters`;
  - `chapters`: per translation, `book_id`, `chapter`, `osis` (`PSA.3`),
    `verse_count`, and `superscription` (a Psalm's title, never in verse 1);
  - `verses`: per translation, `book_id`, `chapter`, `verse`, `osis`
    (`PHP.4.6`), `text` and `omitted`. Every translation has all 31,102 KJV
    verse keys. An omitted verse is a row with `omitted` set and no text.
- **Keys and constraints.** The primary key of `verses` is
  `(translation_id, book_id, chapter, verse)`, with a unique
  `(translation_id, osis)`. A range never leaves its book, so a passage read is
  one index range on `(chapter, verse)`, including cross-chapter ranges. Check
  constraints hold `osis` to the numbers, and text to `omitted` (text present
  and non-empty, or omitted with none). Verses reference their chapter, and
  chapters their translation and book.
- **Postgres:** the schema is `apps/api/src/db/schema.ts`. drizzle-kit
  generates the migrations into `apps/api/src/db/migrations/` (committed,
  never edited; CI fails if the schema changes without one), and
  `pnpm --filter @lamp/api db:migrate` applies them. The pipeline never
  creates tables.
- **`lamp load`** merges, in one transaction:
  - it checks that the live tables have exactly the columns it writes, and
    fails with a hint to migrate if not;
  - it copies the rows into temporary tables, deletes the rows that are gone
    (children first), then inserts new rows and updates changed ones (parents
    first);
  - unchanged rows are never rewritten, so a second run changes nothing. Any
    error rolls the whole load back.
  It reads `DATABASE_URL` (Neon's direct, unpooled URL).
- **TLS to Neon:** connections verify the server certificate
  (`sslmode=verify-full`), not just encrypt (`require`). Node's `pg` uses its
  own CA store. psycopg's bundled libpq can't find the macOS roots with
  `sslrootcert=system`, so the pipeline's URL names the CA file
  (`sslrootcert=/etc/ssl/cert.pem` on macOS). See the `.env.example` files.
- **`bible.db`:** STRICT, `WITHOUT ROWID` tables with the same checks and
  keys. `PRAGMA user_version` is the schema version (1), bumped when the
  tables change. It's built into a temporary file and moved into place, so a
  failed build keeps the old file. The same rows built with the same SQLite
  library give the same bytes (SQLite writes its version into the header). It
  is about 17.6 MB.
- **Tests:** the `lamp load` tests apply the committed drizzle migrations to a
  fresh schema in `TEST_DATABASE_URL` (the `lamp_test` database locally, a
  service container in CI) and are skipped without it. The sample text is
  pipeline output: Psalm 3, Acts 8 and Philippians 4, normalized from the
  helloao fixtures.

## Dataset Credits

How the Holy Algorithm credit reaches Postgres, so `/v1/sources` reads it from
the database like the translations' sources (unit 6b, decided 2026-12-14).

- **Tables** (in `apps/api/src/db/schema.ts`, migrated by drizzle-kit):
  - `datasets`: `id` (`holy_algorithm`), `title`, `creator`, `homepage`,
    `version`, `doi`, `license`, `license_url`, `credit` (the line shown to
    people: "Topic data: Holy Algorithm (holyalgorithm.app), CC BY 4.0");
  - `dataset_files`: `dataset_id`, `name`, `url`, `sha256`, one row per
    pinned file.
- **Keys and constraints** (migration `0001_dataset_credits`): every column is
  `NOT NULL`. The primary key of `dataset_files` is `(dataset_id, name)`, and
  `dataset_id` references `datasets`. Check constraints hold `datasets.id` to
  lowercase and underscores, `credit` to non-empty, and `sha256` to 64
  lowercase hex digits.
- **Written by `lamp load`**, in the same transaction and with the same merge
  and column check as the Bible tables. A failure in either rolls back both.
  The values come from the pinned record in `pipeline/lamp/sources.py` (the
  same `attribution` that `holy_algorithm.json` carries, plus the dataset's
  `id`), so a re-pin updates them with no API change. A file or dataset
  that's no longer pinned is deleted. The rows are built in
  `pipeline/lamp/credits.py` (`CREDIT_TABLES`), apart from the Bible rows in
  `lamp/rows.py`.
- They don't go into `bible.db`. The app's Sources and credits screen gets the
  credit from pack metadata (unit 7).

## Data API v1

The public read routes (unit 6c, decided 2026-12-14). Handlers follow "API
(Hono)" in `code-standards.md`; the response schemas live in
`packages/shared/src/schemas/`.

- **`translation` query param:** `BSB`, `KJV` or `WEB`; the default is `BSB`.
  Anything else is a `400`.
- **`GET /v1/verses/:osis`**: one verse only.
  - A verse ID (`PHP.4.6`). A range or a chapter ID is a `400` that points to
    `/v1/passages`.
  - Response: `{ osis, reference, translation, text }`, or
    `{ osis, reference, translation, omitted: true }` for a verse the
    translation omits (Acts 8:37 in BSB). Never an empty string.
- **`GET /v1/passages/:osis`**: any reference form: a verse range,
  cross-chapter range, chapter or chapter range (a single verse also works).
  - Response: `{ osis, reference, translation, chapters: [{ osis,
    superscription?, verses: [...] }] }`.
  - Each verse is `{ osis, text }` or `{ osis, omitted: true }`, in place and
    in order. An omitted verse is never skipped.
  - A chapter carries its `superscription` only when the passage includes its
    verse 1 (a whole chapter always does). So `PSA.34.12-PSA.34.22` has no
    title and `PSA.34.1-PSA.34.3` has one. The title is never part of verse 1.
  - **No size cap.** A range never leaves its book, so the largest response is
    all of Psalms (2,461 verses, about 300 KB). The verse limit and its
    explicit truncation flag belong to the MCP tools (unit 10), where a
    model's context is the real limit.
- **`GET /v1/sources`**: `{ translations: [{ id, name, source: { provider,
  id, url, sha256 } }], datasets: [{ id, title, creator, homepage, version,
  doi, license, licenseUrl, credit, files: [{ name, url, sha256 }] }] }`, from
  the `translations`, `datasets` and `dataset_files` tables (invariant 10).
- **Labels:** the envelope's `osis`, `reference` (display form, from
  `formatReference`) and `translation` apply to every verse in the response
  (invariant 2).
- **Errors:** `{ error: { code, message } }`, mapped from typed error classes
  in one handler, with no stack traces.
  - `400 invalid_reference`: not a canonical OSIS ID, an unknown book, a
    chapter or verse outside the book table, or verse 0 (never widened to
    the chapter). The `RefError` code is passed through.
  - `400 not_a_verse`: a range or chapter sent to `/v1/verses`.
  - `400 invalid_translation`.
  - `404 not_found`: a valid ID whose verse or chapter doesn't exist in the
    text, such as `PHP.4.24`. In a range, both ends must exist.
  - `500 internal`: anything else, reported to Sentry.
  Error responses send `Cache-Control: no-store`.
- **Caching** (decided 2026-12-14): every successful read sends
  - a strong `ETag`, a hash of the response body, and a `304` on a matching
    `If-None-Match`;
  - `Cache-Control: public, max-age=86400, s-maxage=604800,
    stale-while-revalidate=86400` (a day in browsers, a week on the CDN).
  The text changes only on a deliberate re-pin, which ends with a CDN purge
  (see "Bible Text"). Vercel's CDN acts on `s-maxage` and
  `stale-while-revalidate` and strips them before the response leaves it, so
  a client sees `public, max-age=86400`; `x-vercel-cache: HIT` on a repeat
  request shows the CDN kept it. A `304` is answered from the CDN too.
- **Logs:** one structured JSON line per request: `requestId` (generated per
  request and returned as `X-Request-Id`; a caller's own is ignored), the
  method, the route pattern, the path, the status and the latency. No IPs, no headers, no
  bodies. Sentry captures 5xx errors only, with no request data.
- **Tests:** Vitest with `app.request()` against `lamp_api_test`, its own
  database (separate from the pipeline's `lamp_test`, so the two suites can
  run in parallel), with the committed migrations applied. The sample rows are
  pipeline output, committed as `fixtures/api/bible-sample.json` by a pipeline
  fixture script (`pipeline/tests/fixtures/write_api_fixtures.py`):
  Philippians 4, Psalms 34–35 and Acts 8 in all three translations, every
  book, and the Holy Algorithm dataset rows. Psalm 35 makes cross-chapter
  and chapter ranges testable. The tests read `API_TEST_DATABASE_URL` and are
  skipped without it, like the pipeline's.

## Moments Content and Packs

How curated content is drafted, published as packs and served (unit 7,
decided 2026-12-15).

- **Moments are product definitions, not content.** The 10 moments and their
  order are fixed: `anxious`, `grateful`, `lonely`, `tired`, `grieving`,
  `afraid`, `angry`, `hopeful`, `big-decision`, `joyful` (labels as in
  `project-overview.md`). They live in `packages/shared/src/moments.ts`
  (`MomentId`, `MOMENTS`) and in its Python twin `pipeline/lamp/moments.py`.
  Both are tested against `fixtures/moments.json`, like the refs.
- **Holy Algorithm data supplies references only.** Its topic lists and
  devotional references decide which verses are candidates, and they are
  credited. Its prose (topic answers, verse meanings, devotional text) is never
  shipped. Lamp's own notes and context copy are drafted fresh (see "Staged
  drafting" below).
- **Topic map** (in `pipeline/lamp/moments.py`): each moment draws candidates
  from these Holy Algorithm topics, main topic first:

  | Moment | Topics |
  | ------ | ------ |
  | anxious | Anxiety, Peace, Trusting God |
  | grateful | Thankfulness, Joy |
  | lonely | Loneliness, Friendship, Comfort |
  | tired | Strength, Encouragement, Comfort |
  | grieving | Grief, Comfort |
  | afraid | Fear, Courage |
  | angry | Anger, Patience, Forgiveness |
  | hopeful | Hope, Encouragement |
  | big-decision | Wisdom, Trusting God |
  | joyful | Joy, Thankfulness |

- **`lamp draft`** (Python `openai` SDK, on purpose only, never in `lamp all`):
  - `lamp draft moments [--moment ID]`: one call per moment. The candidates
    are the mapped topics' verses (deduplicated, at most 3 verses each), sent
    with their BSB text from Postgres. The model returns 12 references in
    feed order, each with a one-line rationale for the reviewer.
  - `lamp draft votd`: one call per month. The candidates are every Holy
    Algorithm reference (topic verses, the 30 devotionals and the verse
    meanings; 442 of the 451 span at most 3 verses), seeded with the 30
    devotional references, which the prompt asks to place. The model returns
    one reference per day, with no reference used twice in the year. Entries
    are keyed `MM-DD`, 365 days; Feb 29 reuses Feb 28.
  - The model answers with structured output parsed into pydantic
    (`client.responses.parse`). It never writes verse text. Every reference
    must be one of the candidates and unique in its group, or the call is
    retried once and then that group fails the run. Nothing invalid is
    written.
  - Model: `gpt-6.2-sol`, pinned in `pipeline/lamp/draft/config.py` with its
    prices. The prompts are versioned files in `pipeline/lamp/draft/prompts/`.
    Each call logs the model, prompt version, tokens and estimated cost, and
    `pipeline/out/draft-report.json` records the run. A full run costs about
    $1.
  - Re-running keeps approved and rejected rows. It replaces only rows still in
    `draft`, never offers a rejected reference again for that group, and fills
    each group up to its size around the approved ones.
  - It reads `DATABASE_URL` and `OPENAI_API_KEY`. Tests use a fake client and
    never call OpenAI.
- **Staged drafting** (decided 2026-12-15): unit 7 drafts the moment lists
  (10 × 12) and the verse of the day (365). Unit 8 drafts new-reader notes and
  context copy only for verses approved in the admin tool (unit 8b). Kids
  explanations come with unit 26. The ritual has no drafted content: its Reflect
  and Pray lines are fixed app copy (decided 2026-12-19).
- **`drafts` table:** one row per item, so the admin tool (unit 8) can approve
  or reject one at a time or in bulk by group:
  - `kind` (`moment_verse` or `votd`), `group_key` (the moment ID, or the
    month `01`–`12`), `item_key` (the OSIS ID, or `MM-DD`), `position` (feed
    order, or the day of the month) and `osis`;
  - `source` (the Holy Algorithm topic or `devotional`) and `rationale`
    (shown to the reviewer only; never published);
  - `status` (`draft`, `approved` or `rejected`), `model`, `prompt_version`,
    `run_id`, `created_at` and `reviewed_at`;
  - unique on `(kind, group_key, item_key)`.
  Approved rows are the content: there are no separate moment or
  verse-of-the-day tables. Reviewer edits arrive with unit 8.
- **Helplines are hand-entered, not drafted:** US only for v1 (988, call and
  text), plus the findahelpline.com fallback, in
  `apps/api/src/content/helplines.ts`. Each entry records its source URL. It is
  validated by the shared schema, and a change ships with the next publish.
- **Pack format** (zod in `packages/shared/src/schemas/packs.ts`). Every file
  is `{ format: 1, ... }`, serialized deterministically with a trailing
  newline, so its bytes and SHA-256 are stable:
  - `moments.json`: `{ sources, moments: [{ id, label, verses: OsisRef[12] }] }`
    in the fixed order;
  - `votd.json`: `{ sources, days: [{ date: 'MM-DD', osis }] }`, 365 days;
  - `helplines.json`: `{ regions: [{ region, name, call?, text?, url, source }],
    fallback: { name, url } }`;
  - `sources.json`: the translations (`id`, `name`) and the credited datasets
    from the `datasets` table, so the app's Sources and credits screen reads
    them offline (invariant 10).
  `sources` in a content file lists the dataset IDs it draws on
  (`["holy_algorithm"]`). Later units add `notes`, `context` and
  `kids` files with their own schemas.
- **Publishing (one builder):** `apps/api/src/services/publish.ts`:
  1. takes an advisory lock and reserves a new version;
  2. reads the approved drafts, the moments, the helplines and the credits from one
     repeatable-read snapshot;
  3. builds and validates every file;
  4. uploads them to Vercel Blob at `packs/{version}/{name}.json` (public,
     `cacheControlMaxAge` one year);
  5. in one transaction, inserts the version and its files and makes it
     current.
  It refuses to publish unless every moment has exactly 12 approved verses and
  every day has an approved verse. Versions are integers from 1. A failed
  attempt reserves a version and may leave partial Blob objects, but the next
  attempt reserves a different version and never overwrites those paths.
  Committed files are never rewritten (invariant 4). Unit 7 runs it with `pnpm --filter @lamp/api
  packs:publish`; unit 8's Publish button calls the same function. The diff
  and rollback come with unit 8.
- **Pack tables:**
  - `pack_versions`: `version`, `published_at` and `current` (a partial
    unique index allows one current version);
  - `pack_reservations`: versions reserved before Blob uploads, so retry
    attempts never reuse an existing or partially uploaded path;
  - `pack_files`: `version`, `name`, `url`, `sha256`, `bytes` and `body` (the
    exact bytes uploaded).
  Keeping the bodies lets the read routes and `lamp pack` work without
  fetching Blob, and makes rollback a pointer change.
- **Blob stores:** `lamp-packs-dev` (Development and Preview) and `lamp-packs`
  (Production), each through `BLOB_READ_WRITE_TOKEN`. Fixture packs only ever
  go to the dev store. The production store's first version is the first
  approved publish (unit 8).
- **`lamp pack`** (in `lamp all`; reads `DATABASE_URL`): copies the current
  version's files and a `manifest.json` from `pack_files` into
  `apps/mobile/assets/packs/`, the pack set bundled with the app. With no
  published version it writes nothing and says so. It runs against Neon when
  preparing an app build. It accepts both the original four-file manifests and
  current six-file manifests, preserving each version's file order. Current
  versions include notes and context.
- **Read routes** serve the current published version, so the API and the app
  always agree:
  - `GET /v1/packs/manifest`: `{ version, publishedAt, files: [{ name, url,
    sha256, bytes }] }`;
  - `GET /v1/moments`: `{ packVersion, moments: [{ id, label, count }] }`;
  - `GET /v1/moments/:id`: `{ packVersion, id, label, verses: [{ osis,
    reference }] }`. References only; clients read the text from
    `/v1/passages`.
  - All three send a strong `ETag` and `Cache-Control: public, max-age=300`.
    An unknown moment ID is `400 invalid_moment`, and before the first
    publish they return `404 not_found`.
  - `GET /v1/context/:osis` ships with the context copy (unit 8b).
    It uses the same strong ETag and five-minute cache policy as the other
    current-pack reads.
- **Context in the app** (unit 20, decided 2026-12-19): read from the cached
  `context` pack, so it works offline; the app doesn't call
  `/v1/context/:osis`. A verse uses its own entry, or else the shortest entry
  that contains it (`apps/mobile/src/data/context.ts`). With no entry, or a
  legacy four-file pack, the app hides the Context action. The pack holds no
  passage bounds: the app shows the whole chapter from `bible.db`.
- **Tests:**
  - the publish service runs against `lamp_api_test` with an in-memory Blob
    store;
  - the read routes use a published fixture version;
  - `lamp draft` runs with a fake OpenAI client against `lamp_test`;
  - the approved fixture content (real Holy Algorithm references, never
    published to production) is pipeline output, written by a fixture script
    like the Bible sample.

## MCP Server

Unit 10 serves the public read-only MCP surface at `/mcp` with the
`@modelcontextprotocol/sdk` Streamable HTTP transport. The route is stateless:
clients receive JSON responses and do not need a server-managed session.

- `find_verses_for_moment` resolves Lamp's reviewed pack list and returns exact
  verse text in the requested translation.
- `find_verses_for_situation` calls the same `matchSituation` service and
  database as `/v1/match`; it shares the 30-request-per-minute server-instance
  limit and crisis-first behavior.
- `get_passage` accepts a canonical OSIS ID and returns exact text, with a
  100-verse MCP result cap and an explicit `truncated` flag.
- `lookup_reference` accepts a human or canonical reference and returns the
  same labeled passage shape.
- `check_saying` compares supplied saying text against the exact text of a
  supplied human or OSIS reference. It does not accept an exact match without
  a reference.

MCP tools read from Postgres or the existing matching services only. They
never invent verse text or bypass OSIS/reference validation. Tool calls never
log user text or store IPs.

## Auth and Access Model

- **App users:** no accounts, no auth, no IDs. The device owner is the only
  user.
- **Public API and MCP:** anonymous and read-only, apart from `/v1/match`. The
  MCP server is public on purpose, so anyone (including a reviewer) can connect
  it to ChatGPT or Claude.
  - Matching MCP calls share `/v1/match`'s 30-request-per-minute
    server-instance limit. Other MCP tools do not use that limiter. IPs are
    never stored or logged.
  - Free-text and `check_saying` input are capped at 500 characters.
- **Admin:** one admin account. Its hashed password lives in an env var. A
  signed, HTTP-only session cookie with a short TTL guards `/admin` and the
  publish action. CSRF tokens on forms.
- **Secrets** (OpenAI, database, Blob, Sentry, admin) live only in server
  env vars. Never in the app bundle or `EXPO_PUBLIC_*`.

## Free-text Matching (`POST /v1/match`)

Unit 9 implementation uses `gpt-6.2-sol` for moment classification and fit
scoring, and `text-embedding-3-small` at 1,536 dimensions for verse retrieval.
The verse search keeps the top 30 candidates, accepts fit scores of `0.7` or
higher, and merges at most 3 extras after the first curated verse. The public
route is limited to 30 requests per minute per server instance; the final
cross-instance Redis decision remains serverless infrastructure work.

1. Validate `{ text (1–500 chars), translation: 'BSB'|'KJV'|'WEB', region? }`.
2. **Crisis, keywords first:** the shared crisis keyword list runs on `text`
   before anything else. A hit sets `crisis: true` at once, without waiting for
   any network call. Then, in parallel:
   - **Crisis, second check:** OpenAI Moderation on `text`. Any self-harm
     category flagged also sets `crisis: true`. It adds no new processor: the
     text already goes to OpenAI for classification and embedding.
   - **Moment:** the model classifies `text` into one of the 10 moments, or
     `none`, with structured output parsed by zod.
   - **Search:** embed `text` and retrieve the top N candidate verses (for
     example 30) from the whole Bible with pgvector.
3. Hybrid result:
   - start from the moment's curated, reviewed 12-verse list;
   - the model scores the search candidates for fit with the person's situation
     (it sees only OSIS ID plus text, and answers by ID); keep the best 2–3 that
     pass a threshold and aren't already in the list;
   - insert them after the first curated verse (positions 2–4);
   - retain all 12 curated verses, so a response may contain up to 15 references;
   - drop any ref not among the candidates.
   With `none` as the moment, use the best search results only if enough pass
   the threshold, otherwise `no_match`. If classification fails, return
   `no_match`; a successfully classified `none` may use search-only results. If
   search or scoring fails after a moment is classified, return the curated
   list alone.

   **Budget cutoff:** once the day's estimated AI spend (a running total in
   `counters_daily`, in micro-USD) reaches the daily budget, `/v1/match` makes
   no paid model calls (classification, embedding, scoring) until the next UTC
   day. The default is USD 10; `AI_DAILY_BUDGET_USD` can override it. A zero,
   blank, invalid, or negative limit, or a failed spend query, blocks paid calls
   and uses the per-moment keyword list in `packages/shared`, or returns
   `no_match`. At 80% of the configured limit, the API emits a structured
   warning log before continuing paid calls. The hard cutoff remains at 100%.
   Operators can inspect one UTC day's aggregate calls, tokens, cost and
   reservations with
   `pnpm --filter @lamp/api costs:dashboard [YYYY-MM-DD]`.
   The budget is checked before each paid step; if it is reached
   during a request, the remaining paid steps stop and the keyword fallback is
   used. Admission uses a transaction-scoped Postgres advisory lock and
   reserves a conservative per-call maximum, based on the request input bound,
   model pricing and enforced output-token cap. Concurrent calls may proceed
   when their combined reservations fit within the remaining budget; they no
   longer reserve the entire remainder. Automatic SDK retries are disabled on
   paid calls so one reservation bounds one provider attempt. A reservation is
   replaced by actual usage after a response. Missing or invalid usage, or
   accounting failure, leaves the reservation until the next UTC day, failing
   closed. Chat cost accounting distinguishes ordinary input, cached input,
   cache-write input and output tokens. Classification and scoring use low
   reasoning effort and a 25,000-token output cap, including reasoning tokens.
   Incomplete responses log their reason and settle against reported usage
   before the normal fallback. Moderation is free and still runs, so crisis
   detection is unchanged.
4. Respond with `{ status: 'ok'|'no_match', crisis, moment?, references: OsisRef[] }`.
   No verse text. Each AI call logs its model, prompt version, token counts and
   estimated cost; daily aggregate counters store calls, input, cached-input,
   cache-write and output tokens, and micro-USD cost without user text or
   identifiers.
5. The app renders the text from `bible.db`. If `crisis` is true, the feed
   leads with the support card for the device region, then Psalm 34:18. The app
   runs the same keyword list on the device first, before it sends the text. On
   a hit the card shows at once, including offline or when the request fails.

## Invariants

1. Verse text shown anywhere (app, API, MCP) comes from pipeline-validated
   public-domain sources, addressed by OSIS ID. Models choose references and
   never produce verse text. The accuracy eval guards this in CI.
2. Every rendered or returned verse carries its reference and translation label.
3. No accounts and no personal data:
   - no app analytics SDK;
   - no client events;
   - no stored IPs, text or device IDs.
   Metrics are server-side daily aggregates of requests the server already
   receives. The Settings line "Everything stays on this iPhone. No account, no
   tracking." must stay true.
4. A published data-pack version is immutable. Clients and CDN may cache it
   forever.
5. At runtime, neither the apps nor the API call upstream sources (helloao,
   GitHub, Zenodo, jsDelivr). Only `pipeline/` does.
6. Only server code holds secrets.
7. The app works offline for everything except free-text matching:
   - moments, reader, Saved, ritual and Kids;
   - the last cached or bundled pack.
8. Theme tokens only in UI. Raw hex values only in `apps/mobile/src/theme/tokens.ts`
   (and the widget's Swift color file generated from it).
9. No streaks or guilt copy. The crisis path never uses red or warning styling.
10. Holy Algorithm data is credited wherever it appears: pack metadata, the API
    `/v1/sources`, and the app's Sources and credits screen.
