# Progress Tracker

Update this file after every meaningful implementation change.

## Current Phase

- Phase B (iPhone app).

## Current Goal

- Unit 22: Home screen widget.

## In Progress

- Unit 22: Home screen widget. Not started.

## Completed

- Product and screen spec, in `project-overview.md` and `ui-context.md`.
- Design tokens finalized and checked against WCAG AA in all three themes
  (approved 2026-12-14; see `ui-context.md`).
- Product and architecture decisions, 2026-12-14 (see Architecture Decisions).
- Unit 1, monorepo scaffold (2026-12-14): pnpm + Turborepo with a pnpm
  catalog; `apps/api` (Hono hello route, Vitest), `packages/shared` (empty
  `refs`, zod); `pipeline/` (uv, ruff, mypy strict, pytest, `lamp` CLI stub);
  GitHub Actions CI; `.env.example` files; Biome with the `openai` import
  boundary and a GritQL raw-hex ban for `apps/mobile`; Biome in the
  PostToolUse hook.
- Unit 2, OSIS references (2026-12-14): `@lamp/shared/refs` and
  `pipeline/lamp/refs.py`, which parse and format IDs and display references,
  and handle ranges and containment, with USFM book codes. Both are tested
  against one fixture, `fixtures/refs.json`, which holds the 66-book table
  with aliases and 108 cases. All 610 references in Holy Algorithm's GitHub
  data parse.
- Unit 3, ingest and normalize Bible text (2026-12-14):
  - `lamp ingest` caches BSB, `eng_kjv` and `ENGWEBP` from helloao, each pinned
    by SHA-256.
  - `lamp normalize` writes byte-reproducible `pipeline/out/bible/*.json` with
    31,102 KJV-versification keys per translation.
  - Superscriptions have their own field.
  - Omitted verses are explicit, pinned records (BSB 16, WEB 4).
  - WEB's Romans doxology is moved to 16:25–27.
  - BSB `[’’]` and KJV `¶` are stripped.
  - A golden test covers Philippians 4. See "Bible Text" in `architecture.md`.
- Unit 4, Holy Algorithm data (2026-12-14):
  - `lamp ingest` also caches the four Zenodo CSVs (record 25138091, v1.0),
    each pinned by SHA-256.
  - `lamp validate` resolves all 755 references in BSB, KJV and WEB: 510
    topic_verses, 100 verse_meanings and 30 devotionals rows, plus 115
    citations in topic answers.
  - It always writes `out/report.json`. It writes `out/holy_algorithm.json`
    (start/end OSIS IDs and the CC BY attribution) only when every reference
    resolves; otherwise the run fails.
  - See "Holy Algorithm Data" in `architecture.md`.

- Unit 5, load and build (2026-12-14):
  - a drizzle schema and first migration in `apps/api` for `translations`,
    `books`, `chapters` and `verses`;
  - `lamp load` merges the text into Postgres in one transaction, after a
    column check, and a second run changes nothing;
  - `lamp build-bible-db` writes the same rows to
    `apps/mobile/assets/bible.db` (17.6 MB, byte-reproducible, committed);
  - `lamp all` runs without `embed`;
  - local Postgres through `docker-compose.yml`, the same image in CI, and a
    migration drift check;
  - Neon (Postgres 18.7, `aws-us-east-1`, through the Vercel Marketplace) is
    migrated and loaded: 31,102 verses per translation, BSB 16 and WEB 4
    omitted.
  See "Bible Tables" in `architecture.md`.

- Unit 6a, BSB whitespace errata (2026-12-14):
  - 56 stray spaces in 51 BSB verses, pinned on the BSB source in
    `sources.py`. Each fix may only delete whitespace and must match its verse
    exactly once, and each was checked against the publisher's own text;
  - `out/bible/*.json` records the applied `errata`;
  - `lamp all` is clean and byte-reproducible. The load updated exactly the 51
    verses, locally and on Neon, and `bible.db` was rebuilt.
  Still to do: report the typos upstream to helloao (the user).
  See "Bible Text" in `architecture.md`.

- Unit 6b, dataset credits in Postgres (2026-12-14):
  - the `datasets` and `dataset_files` tables (migration
    `0001_dataset_credits`), with keys and check constraints;
  - `lamp load` writes the Holy Algorithm credit from the pinned record
    (`lamp/credits.py`), in one transaction with the Bible tables; a second
    run changes nothing, and `bible.db` is unchanged;
  - Neon is migrated and loaded (1 dataset, 4 files).
  See "Dataset Credits" in `architecture.md`.

- Unit 6c, Data API v1 (2026-12-14):
  - `GET /v1/verses/:osis`, `/v1/passages/:osis` and `/v1/sources`, with the
    `translation` param. Errors are typed, in one envelope, and `no-store`.
  - Caching: a strong body-hash `ETag`, `304`, and the text `Cache-Control`.
  - Logs: one JSON line per request. Sentry gets 5xx errors only, with no
    request data.
  - The response schemas live in `@lamp/shared/schemas`.
  - The database is reached through `pg` with `attachDatabasePool`.
  - The deploy is an esbuild bundle (`dist/app.js`) on Vercel in `iad1`.
  - Tests: 45 Vitest tests against `lamp_api_test`, loaded from
    `fixtures/api/bible-sample.json` (Philippians 4, Psalms 34–35, Acts 8),
    which is pipeline output checked by pytest. CI runs them against a
    Postgres service and builds and imports the bundle.
  - The Neon database was recreated (endpoint `ep-royal-recipe`, `us-east-1`),
    then migrated and loaded: 31,102 verses per translation, BSB 16 and WEB 4
    omitted, and the credit.
  - The preview was verified through the CDN: `HIT` on repeat requests and a
    `304` from the CDN.
  Still to do: confirm `SENTRY_DSN` is set on the Vercel project (the user),
  and see one test 5xx reach Sentry.
  See "Data API v1" in `architecture.md`.

- Unit 7, Moments content and packs (2026-12-15):
  - Shared moments and pack schemas, migration `0002_content_and_packs`,
    `lamp draft` and `lamp pack`, the publish service, and the manifest and
    moment routes are implemented and tested.
  - The real `lamp draft` run left 120 moment verses and 365
    verse-of-the-day entries as `draft` for Unit 8 review.
  - The dev Blob store is public. Fixture pack version 1 was published:
    every file matched its manifest SHA-256, repeat CDN requests were cached,
    and `lamp pack` copied the 4 files correctly. The fixture bundle was
    removed from `apps/mobile/assets/packs/`.
  - The production store awaits the first user-approved Unit 8 publish.
  See "Moments Content and Packs" in `architecture.md`.

- Unit 11, Evals in CI (2026-12-16):
  - the eval runner checks exact source row counts, normalized quote text,
    including misread rows, nonexistent-reference handling, MCP saying
    verification, crisis recall and matching quality;
  - it requires `API_TEST_DATABASE_URL`, redirects the database URL to that
    test database, disables live OpenAI calls and sets a zero AI budget so
    matching uses the deterministic keyword fallback;
  - the published Holy Algorithm Bible Accuracy Set v1.0 is imported unchanged
    (522 rows) under CC BY 4.0, with its source revision and SHA-256 hashes
    recorded in `apps/api/eval/README.md`;
  - 17 separate comparison errata correct source-gold differences against
    pipeline output without changing the imported rows;
  - CI's eval gate is active and runs `pnpm --filter @lamp/api eval`;
  - ASV quote rows are skipped and reported because Lamp supports BSB, KJV and
    WEB only;
  - Psalm superscriptions and inferred-source spacing are handled by a
    separate `errata.json`; imported originals remain unchanged;
  - a crisis recall miss fails CI, and matching quality is only reported;
  - unit tests cover normalized exact matching, errata, complete fixture
    counts, offline database pinning, crisis recall and the matching report.
  - Verified: 200 supported quote rows passed (100 ASV rows skipped), all
    locate, nonexistent-reference, saying and misread checks passed, 19 crisis
    cases passed, and the 10-case matching report scored 10/10.

- Unit 12, Observability pass (2026-12-16):
  - the existing structured request logs, 5xx Sentry reporting and aggregate
    `counters_daily` metrics are documented as the runtime observability surface;
  - paid AI reservations now log an 80% daily-budget warning and retain the
    existing hard cutoff at 100%;
  - `pnpm --filter @lamp/api costs:dashboard [YYYY-MM-DD]` reports one UTC day's
    calls, tokens, cost and reservations;
  - `README.md` documents the uptime probe and operational alert targets;
  - external Vercel uptime/error-rate provisioning and `SENTRY_DSN` confirmation
    remain deployment actions.

- Unit 13, Mobile scaffold (2026-12-16):
  - Expo SDK 58, Expo Router, strict TypeScript and jest-expo in
    `apps/mobile`;
  - `src/theme` contains the light, dark and kids token sets, typed
    ThemeProvider, type scale and Newsreader fonts;
  - base `Text`, `Button`, `MomentChip` and `Icon` components;
  - the Today, Bible and Saved tab shell is wired under `src/app/(tabs)`.
- Unit 14, Bible tab (2026-12-16):
  - `src/data/bible.ts` uses the bundled `bible.db` through Expo SQLite;
  - the Bible tab lists Old and New Testament books with search;
  - book routes show chapter grids and chapter routes read verses with a
    BSB/KJV/WEB switch, superscriptions and omitted verses.
  - Database setup and reads stay in `src/data/`; chapter and verse references
    use the shared OSIS formatters.
- Unit 15, Packs on device (2026-12-16):
  - `src/data/packs.ts` loads and validates cached pack payloads, syncs the
    manifest, verifies download byte sizes and SHA-256 hashes, validates every
    pack with the shared zod schemas, and swaps a fully staged set atomically;
  - `src/data/api.ts` provides a typed API JSON fetch boundary;
  - the app starts pack sync after fonts load, retaining the cached set on
    network or validation failure;
  - focused pack tests and the full mobile Jest suite pass.
- Unit 17, User data and verse actions (2026-12-18):
  - `lamp.db` opens locally and runs its ordered schema migration for saved
    verses and private verse notes;
  - Save toggles with an amber glow and persists OSIS, translation and moment
    identity without storing verse text;
  - the reader and moment feed provide Save and Note actions;
  - selecting a Bible-reader verse reveals an inline action bar;
  - the Note sheet edits private notes and records a note-dot state;
  - focused user-data tests and the full mobile Jest suite pass.
- Unit 18, Saved tab (2026-12-18):
  - Collections group saved verses by moment, with an Other collection for
    unassociated or retired moment IDs;
  - All / With notes filtering and saved-verse search cover reference, text,
    moment name and private note content;
  - collection detail lists saved verses and note dots, and opens the reader
    at the saved reference;
  - the local repository exposes reactive saved lists and note-aware queries.
- Unit 19, Share (2026-12-18):
  - the verse action rail opens a native-style share modal;
  - the sheet previews Paper, Night and Amber image styles, then captures and
    shares the verse through iOS sharing;
  - focused share tests and the full mobile Jest suite pass.
- Unit 20, Context (2026-12-19):
  - the Context action in the feed and the reader, hidden when no reviewed
    context covers the verse;
  - T-08: the whole chapter opened at the highlighted selection, the reviewed
    notes, and related verses that open the reader;
  - T-09: the Sources sheet, with approved copy that says the notes are
    AI-drafted, reviewed and cite no outside sources;
  - `PacksProvider` also reads the `context` and `sources` packs.
  See `docs/superpowers/specs/2026-12-19-mobile-context-design.md`.
- Unit 21, Daily ritual (2026-12-19):
  - the Today card opens the ritual, then shows "Done today" and "Read again";
  - R-01 to R-04 on one full-screen route, with fixed Reflect and Pray lines. A
    ritual keeps the date and verse it opened with, and "Amen" records the day
    once;
  - "Your thoughts", from a row in Saved: past thoughts, editable and deletable;
  - `lamp.db` has ordered migrations; version 2 adds `ritual_days`. The tests run
    them on a real in-memory SQLite (`src/testing/sqlite.ts`).
  See `docs/superpowers/specs/2026-12-19-mobile-ritual-design.md`.
- WEB source re-pin (2026-12-17): reviewed the updated helloao `ENGWEBP` file;
  48 normalized verse records changed with no key or omitted-verse changes.
  The new SHA-256 is pinned, all references validate, and `bible.db` was
  regenerated to keep on-device and server text aligned. See "Bible Text" in
  `architecture.md`.
- CI scope (2026-12-18):
  - the pinned helloao and Zenodo files are committed in `pipeline/sources/`,
    and `lamp ingest` reads them without the network;
  - the evals run in their own CI job, on an empty migrated database, and a
    missing fixture fails it;
  - `lamp check-bible-db` proves the committed `bible.db` holds the pipeline's
    text;
  - `lamp check-upstream` and a weekly workflow report upstream changes in a
    GitHub issue.
  The checks stay advisory; see Architecture Decisions.
  See the CI row in `architecture.md`.

## Next Up

Build in this order. Each line is one unit. Phase A is the backend; it comes
first.

### Phase A: data platform

1. **Monorepo scaffold.** Done; see Completed.
2. **OSIS references.** Done; see Completed.
3. **Pipeline: ingest and normalize Bible text.** Done; see Completed.
4. **Pipeline: Holy Algorithm data.** Done; see Completed.
5. **Pipeline: load and build.** Done; see Completed.
6. **Data API v1.** Done; see Completed. Three units, in order (split
   2026-12-14, per the split rules):
   - **6a. Pipeline: BSB whitespace errata.** Done; see Completed.
   - **6b. Pipeline: dataset credits in Postgres.** Done; see Completed.
   - **6c. Data API v1.** Done; see Completed.
7. **Moments content and packs.** Done (2026-12-15). Kept as one unit (decided
   2026-12-15). See
   "Moments Content and Packs" in `architecture.md`.
   - `MomentId` and `MOMENTS` in `packages/shared`, the Python twin, and the
     shared `fixtures/moments.json`.
   - Migration `0002`: `drafts`, `pack_versions` and `pack_files`.
   - `uv run lamp draft moments|votd`: `gpt-6.2-sol`, structured output,
     references only, chosen from Holy Algorithm candidates through the topic
     map, written as `draft`. It costs money and isn't deterministic, so
     `lamp all` never runs it.
   - The pack format (shared zod): `moments`, `votd`, `helplines` and
     `sources`. Helplines are hand-entered (US 988 plus the fallback).
   - The publish service in `apps/api` (Vercel Blob plus Postgres), run with
     `pnpm --filter @lamp/api packs:publish`, proven end to end on the dev
     Blob store with fixture content.
   - `lamp pack` copies the current version into the app's bundled set.
   - `GET /v1/packs/manifest`, `/v1/moments` and `/v1/moments/:id`, with
     `ETag` and `Cache-Control`.
   - A real `lamp draft` run, leaving drafts for review in unit 8.
- Unit 8a, Admin review and publishing (2026-12-15):
   - password and signed-session login with CSRF protection;
   - server-rendered draft list with filters, edit, approve, reject and bulk
     review;
   - publish preview and diff against the current pack, new-version publish,
     rollback and an immutable `admin_audit_log`;
   - migration `0004_admin_audit_log`;
   - Vitest coverage for auth, review database actions and audit records.
- Unit 8b, Notes and context (2026-12-15):
   - shared `notes` and `context` pack schemas and pack files;
   - `lamp draft notes` and `lamp draft context` draft only for approved verses;
   - note/context payload review and editing in the admin tool;
   - `GET /v1/context/:osis`;
   - migration `0005_note_context_drafts`;
- Unit 8, Admin tool (2026-12-15):
  - Login, draft review/edit, approve/reject and bulk actions, publish preview
    and diff, publish, rollback and immutable audit logging.
  - Notes and context drafting, review, pack files and `GET /v1/context/:osis`.
  - Migrations `0004_admin_audit_log` and `0005_note_context_drafts`.
  - PR review fixes cover CSRF stability, payload validation, atomic publish
    auditing, draft concurrency, context caching, legacy manifest reads and
    six-file pack copying with legacy-version support.
- Unit 9, AI adapter, embeddings and `/v1/match` (2026-12-15):
  - shared crisis keywords and server-side moment keyword fallback;
  - the AI adapter interface, OpenAI implementation and fake adapter;
  - migration `0006` for 1,536-dimension pgvector verse embeddings and
    server-side daily counters;
  - `lamp embed` for the BSB verse index;
  - hybrid `POST /v1/match`, with Moderation, classification, vector search,
    fit scoring, curated-list merge and crisis-first Psalm 34:18 fallback;
  - a 30-request-per-minute per-instance limit and typed `429` errors.
  - Review hardening: estimated per-call cost and prompt metadata, fail-closed
    daily budget, full curated-list retention, word-boundary keyword fallback,
    per-step bounded budget reservations, cache-write accounting, capped model
    output with retries disabled for paid calls, and atomic embedding
    replacement with failure reports that retain token usage.
8. **Admin tool.** Done (2026-12-15); see Completed.
9. **AI adapter, embeddings and `/v1/match`.** Done (2026-12-15); see Completed.
   - `apps/api/src/ai/`: the adapter interface plus the OpenAI implementation
     (direct `openai` SDK), and a fake for tests.
   - `lamp embed`: OpenAI embeddings for every verse into pgvector.
   - Hybrid matching: Moderation + keywords for crisis, moment classification,
     vector search, fit scoring, merge into the curated list (see
     `architecture.md`).
   - Rate limit; per-step token and cost logging; a daily budget alarm and a
     hard cutoff with bounded concurrent reservations (keyword moment fallback,
     a per-moment keyword list in `packages/shared`).
10. **MCP server.** Done (2026-12-16):
    - `/mcp`, public and read-only: `find_verses_for_moment`,
      `find_verses_for_situation`, `get_passage`, `lookup_reference`,
      `check_saying`. The tools that call OpenAI share `/v1/match`'s rate limit.
    - Stateless Streamable HTTP JSON transport with CORS, tool schemas and
      100-verse passage truncation. Protocol tests cover initialization,
      tool listing, `check_saying` and CORS.
11. **Evals in CI.** Done (2026-12-16); see Completed.
    - Crisis recall gate (blocking) and the matching quality report
      (non-blocking), from the labeled set built in unit 9.
12. **Observability pass.**
    - Done (2026-12-16); see Completed.

### Phase B: iPhone app

13. **Mobile scaffold.** Done (2026-12-16); see Completed.
    - `apps/mobile`: Expo, TypeScript strict, Expo Router, `src/` layout,
      jest-expo.
    - `src/theme` with the light, dark and kids tokens, the type scale,
      `ThemeProvider`, and Newsreader.
    - Base components: `Text`, `Button`, `MomentChip`, `Icon`.
    - Tab shell (Today, Bible, Saved).
14. **Bible tab.** Done (2026-12-16); see Completed.
    - `src/data/bible.ts`, then B-01 Books (Old/New, search), B-02 Chapters,
      B-03 Reader with the BSB/KJV/WEB switch.
15. **Packs on device.** Done (2026-12-16); see Completed.
    - `src/data/packs.ts`: a cached pack set, manifest sync, zod validation,
      SHA-256 verification and an atomic swap.
16. **Today and feed.** T-01 Today (chips, the verse-of-the-day card, the input
    with its privacy note), T-03 moment feed, T-04 new-reader note.
17. **User data and verse actions.** Done (2026-12-18).
18. **Saved tab.** Done (2026-12-18). S-01, S-02, S-03.
19. **Share.** Done (2026-12-18). The T-07 share sheet (Paper, Night, Amber).
20. **Context.** Done (2026-12-19); see Completed. T-08 Context and the T-09 Sources sheet, from the
    context pack.
21. **Daily ritual.** Done (2026-12-19); see Completed. R-01 to R-04, with the
    days-this-month count, and Your thoughts.
22. **Home screen widget.**
    - A medium WidgetKit widget (SwiftUI, through `@bacons/apple-targets`):
      today's verse of the day with its reference, plus a quiet "Done today"
      check once the ritual is complete. No streaks.
    - The app writes the next 7 days of verse text, and today's ritual state, to
      App Group storage, so the widget changes at midnight without the app.
    - A tap deep-links into today's ritual.
23. **Onboarding and reminder.** O-01 to O-05, the O-05b permission prompt, and
    a local daily notification.
24. **Settings.** X-01, including Sources and credits, and Erase all my data.
25. **Free text in the app.** T-02 typing, Z-01, Z-03, Z-02 offline, and the
    T-05 support card from the helplines pack (with the local keyword
    fallback).
26. **Kids.** Kids theme, K-01 to K-03, with six hand-written SVG feeling
    scenes (Reanimated idle loops). The Kids content and art are approved by
    the user; the content goes through the admin tool.
27. **Polish.** Dynamic Type at the largest size (T-03a), Reduce Motion,
    VoiceOver, a dark-mode contrast pass, the app icon and splash.

## Open Questions

- **Unit 18 Saved empty-state copy.** The Saved tab currently uses provisional copy
  for "No saved verses" and "No notes yet". Replace it with user-approved copy
  before publication.
- **Unit 20 end-to-end verification.** Context still needs a simulator or
  iPhone check in Light and Dark, with a synced pack that has approved context:
  the opening position, the highlight, the Sources sheet height and the four
  verse actions at large text sizes.
- **Unit 20 unavailable copy.** A link to a verse with no context shows the
  provisional "Context isn't available for this verse." The app's own buttons
  never lead there. Replace it with user-approved copy before publication.
- **Unit 21 end-to-end verification.** The ritual and Your thoughts still need a
  simulator or iPhone check in Light and Dark, with a synced pack: the keyboard
  over the thought field, large text sizes, VoiceOver, Reduce Motion, and an
  update over an install that already has saves and notes.
- **Unit 21 provisional copy.** Replace with user-approved copy before
  publication: "Leave without finishing?" / "What you wrote won't be kept.",
  "Delete this thought?" / "You can't undo this.", "That thought isn't
  available." and "No thoughts yet".
- **`lamp.db` and device backups.** `expo-sqlite` keeps `lamp.db` in the app's
  Documents folder, which iOS includes in iCloud and computer backups, so "Only
  on this iPhone." and "Everything stays on this iPhone." may not be strictly
  true for notes (unit 17) and ritual thoughts (unit 21). Either exclude the file
  from backups, which loses that data when moving to a new phone, or adjust the
  copy. Decide before publication.
- **Unit 15 bundled pack set.** No approved pack bundle is present in
  `apps/mobile/assets/packs/` yet. Unit 15's cached sync is implemented, but
  the first-install fallback must be supplied from an approved published pack
  and copied by `lamp pack` only after Unit 8 content approval. The app also has
  no code that reads a bundled set yet, so that must be added with the files.
- **Unit 16 empty-state copy.** Today and feed need a product-approved message
  for the case where no published pack is available. The current unavailable
  and retry messages are provisional.
- **Unit 16 end-to-end verification.** The app still needs first-install
  verification with an approved pack bundle and iOS simulator checks in Light
  and Dark before its full offline behavior is verified.
- **New BSB file upstream.** helloao published a new BSB `complete.json` on
  2026-12-17 (SHA-256 `1656c491…`). Lamp stays on the pinned file until the new
  text is reviewed and re-pinned as its own unit.
- **Accuracy Set coverage vs the full BSB edition comparison.** The active eval
  compares all its BSB/KJV rows against normalized pipeline text; 17
  source-gold discrepancies are handled only by `apps/api/eval/errata.json`.
  This does not resolve the broader BSB-vs-publisher differences below.
- **helloao's BSB vs the publisher's BSB.** Compared on 2026-12-14 with
  bereanbible.com/bsb.txt, after the 6a errata. 29,707 verses match exactly;
  116 more differ only because their Psalm title moved out of verse 1, and the
  16 omitted verses agree. The rest differ:
  - 1,248 verses space their em dashes (`day — yes`) where the publisher
    doesn't (`day—yes`), in helloao's own text pieces;
  - 15 verses differ in more than whitespace: `vvv` in GEN.35.18, brackets in
    EXO.38.28 and JDG.16.14 (`[of silver]`), `. . .` in NUM.26 (10 verses) and
    JHN.21.7, and HAB.3.19 lacks its closing "For the choirmaster. With
    stringed instruments."
  Options: switch BSB to the publisher's file (pinned, with titles split from
  verse 1 and checked against helloao's), or patch helloao further. KJV and
  WEB haven't been compared with their publishers. Decide in unit 11, with the
  Accuracy Set's gold rows in hand.
- **OpenAI data retention.** Free text goes to OpenAI for Moderation,
  classification and embedding. Check OpenAI's current API retention terms
  (default abuse-monitoring retention, and whether zero data retention is
  available), and make sure the input note and Settings › Privacy describe it
  truthfully. Decide in unit 9.

## Architecture Decisions

- **Daily ritual, decided 2026-12-19 (unit 21):** the Reflect and Pray lines are
  fixed app copy, the same every day, so there is no `ritual` pack and no drafting.
  A thought belongs to its ritual day rather than to the verse's note, and people
  can reread, edit and delete it.

- **Context, decided 2026-12-19 (unit 20):** the Context screen shows the whole
  chapter, not a window around the verse or reviewed passage bounds, so it needs
  no pack change. The Sources sheet says plainly that the notes cite no outside
  sources, because they are drafted from the verse text alone.

- **CI scope, decided 2026-12-18 (see
  `docs/superpowers/specs/2026-12-18-ci-scope-design.md`):**
  - a pull request goes red only because of something in that pull request, so
    its checks never contact helloao or Zenodo;
  - the pinned source files are committed, compressed. Running the evals from
    `bible.db` and keeping the files in a GitHub Release were considered;
  - the checks are advisory (decided 2026-12-19, replacing the design's
    blocking merges and deploys): there is no GitHub ruleset on `main` and no
    Vercel Deployment Checks, so a red check is a signal to look before merging;
  - upstream changes are reported weekly and reviewed as their own unit.

- **Evals in CI, decided 2026-12-16 (unit 11):**
  - a failed gate fails CI, and so does a missing fixture or
    `eval-manifest.json` (2026-12-18; until then CI skipped the gate with a notice);
  - ASV quote rows are intentionally skipped and reported, because Lamp ingests
    only BSB, KJV and WEB;
  - imported Accuracy Set originals are immutable; comparison-only corrections
    live in the separate `errata.json` fixture;
  - quote and misread comparisons normalize Unicode, case and punctuation
    boundaries, while saying verification checks exact normalized phrases;
  - crisis recall uses the shared offline keyword fallback, and a miss fails CI;
    matching quality is only reported.

- **Moments content and packs, decided 2026-12-15 (unit 7; see "Moments
  Content and Packs" in `architecture.md`):**
  - unit 7 stays one unit;
  - Holy Algorithm data supplies references only: its topic lists and
    devotional references pick the candidates, and are credited. Its prose
    (answers, meanings, devotionals) never ships, so no commentary is ever
    shown as Scripture. Lamp's notes and context are drafted fresh;
  - staged drafting: unit 7 drafts the moment lists and the verse of the day;
    notes and context are drafted for approved verses only, in unit 8b, which
    also takes `GET /v1/context/:osis`;
  - the model picks only from candidates, through a fixed topic map (each
    moment's main topic plus one or two related ones);
  - drafting model `gpt-6.2-sol` (about $1 a run);
  - helplines: US only for v1 (988, call and text) plus the findahelpline.com
    fallback, hand-entered with a source URL per entry, not drafted;
  - one pack builder: the publish service in `apps/api`, used by a CLI script
    now and the admin's Publish in unit 8. `lamp pack` only copies the current
    version into the app's bundled set;
  - the moment read routes serve the current published version, references
    only;
  - approved `drafts` rows are the content; there are no separate moment or
    verse-of-the-day tables;
  - two Blob stores: `lamp-packs-dev` (Development and Preview) and
    `lamp-packs` (Production);
  - the production domain is `the-holy-algorithm.vercel.app` (the
    `-1` project was removed), with functions in `iad1`.

- **Data API v1, decided 2026-12-14 (unit 6; see "Data API v1", "Dataset
  Credits" and "Bible Text" in `architecture.md`):**
  - `/v1/verses/:osis` takes one verse only; `/v1/passages/:osis` takes any
    range or chapter and groups the verses by chapter;
  - an omitted verse stays in place as `{ osis, omitted: true }`, never empty
    and never skipped;
  - a chapter's superscription comes with a passage only when it includes
    verse 1;
  - no size cap on `/v1/passages`: the worst case is all of Psalms, about
    300 KB. Truncation belongs to the MCP tools;
  - caching: a strong body-hash `ETag`, then `public, max-age=86400,
    s-maxage=604800, stale-while-revalidate=86400`. A re-pin ends with a CDN
    purge;
  - the Holy Algorithm credit moves to Postgres (`datasets`,
    `dataset_files`), written by `lamp load`, so `/v1/sources` reads only the
    database;
  - BSB's stray spaces are fixed by a pinned whitespace-only errata list
    (replacing "keep as published") and reported upstream;
  - unit 6 is split into 6a (errata), 6b (credits) and 6c (the API);
  - the API reaches Postgres through `pg` with a small pool registered with
    `attachDatabasePool` (Neon's recommendation for Vercel Fluid compute),
    not the Neon serverless driver, so tests and production run the same
    driver. The functions run in `iad1`, next to Neon.

- **Load and build, decided 2026-12-14 (unit 5; see "Bible Tables" in
  `architecture.md`):**
  - `lamp all` never runs `embed`: like `draft`, it calls OpenAI, so it runs
    only on purpose. `all` is ingest → normalize → validate → load →
    build-bible-db → pack;
  - unit 5 ships as one unit (schema, load and `bible.db` together);
  - Postgres and `bible.db` hold the same four tables (`translations`,
    `books`, `chapters`, `verses`); superscriptions live on `chapters`, and
    omitted verses are rows with no text;
  - `lamp load` merges in one transaction and never creates tables; drizzle
    owns the schema;
  - local Postgres is the `pgvector/pgvector:0.8.7-pg18` image through Docker
    Compose (with Colima), and the same image is CI's service container. It
    matches Neon, which runs Postgres 18 with pgvector 0.8.7;
  - connections to Neon verify the server certificate (`sslmode=verify-full`);
  - `apps/mobile/assets/bible.db` is committed (binary), because it's
    reproducible and changes only on a deliberate re-pin;
  - the user provisions Neon through the Vercel Marketplace.

- **Holy Algorithm data, decided 2026-12-14 (unit 4; see "Holy Algorithm
  Data" in `architecture.md`):**
  - the source is Zenodo record 25138091 (v1.0), with the four CSVs pinned by
    SHA-256;
  - unresolved references are reported and fail the run. `report.json` is
    always written, and the dataset only when every reference resolves. Since
    the input is pinned, a failure can only follow a deliberate re-pin or a
    pipeline change. A pinned allow-list can be added then if a row needs
    accepting;
  - a reference resolves only when every verse it covers has text in all three
    translations;
  - the verses cited in topic answers are resolved too, and stored as
    `citations`.

- **Bible text, decided 2026-12-14 (unit 3; see "Bible Text" in
  `architecture.md`):**
  - editions: `BSB`, `eng_kjv` (keeps LORD/Lord) and `ENGWEBP`;
  - keys in KJV versification for all three, with WEB's Romans doxology
    moved to 16:25–27;
  - KJV pilcrows are stripped;
  - one line per verse, with poetry lines joined by spaces.
- **Lamp is a platform plus an app, built on Holy Algorithm's open data.** The
  backend (pipeline, API, CDN, MCP, eval, observability) and the Expo app.
- **Backend first.** Phase A comes before the app, because the app depends on
  the packs.
- **Our own versioned data API.** One validated text store, OSIS IDs,
  immutable versioned packs on the CDN, ETags, and no runtime third-party
  fetches. The app, the API and the MCP server all read the same text.
- **Hono on Vercel Functions, Postgres (Neon) + pgvector.** TypeScript end to
  end, and Hono is light and portable. NestJS was considered and rejected as
  too heavy for the surface.
- **Python pipeline with uv.**
- **OSIS everywhere.** The source dataset keys verses by display strings, so a
  single verse never joins to a range that contains it (`Philippians 4:6` and
  `Philippians 4:6-7` are different keys). OSIS IDs with start/end ranges fix
  this. All 2,432 references in the source data parse.
- **Reference IDs, decided 2026-12-14** (see "Reference IDs" in
  `architecture.md`):
  - OSIS-style IDs with USFM book codes (`PHP.4.6`, helloao's codes), not
    OSIS book names;
  - four forms: verse, same-chapter range, cross-chapter range, and chapter
    (with chapter ranges);
  - one-chapter books display as `Jude 1:24`;
  - the shared fixture is `fixtures/refs.json` at the repo root.
- **pnpm + Turborepo monorepo.** Shared types and zod schemas across the API and
  the app.
- **Translations: BSB (default), KJV, WEB.** All are public domain and available
  from helloao.
- **AI vendor: OpenAI only, direct SDK, behind a small adapter.** The user has
  only OpenAI credits. No AI gateway. The adapter keeps a later swap or model
  comparison to one folder.
- **Hybrid free-text matching.** The model labels the moment, which gives the
  curated, reviewed list. Vector search over the whole Bible adds 2–3 extras the
  model scores for fit, and the curated list is the fallback. People still
  mostly see reviewed verses.
- **Crisis detection: keywords first, then Moderation** (decided 2026-12-14).
  - The shared keyword list runs first, on the device before sending and on
    the server before any model call. A hit shows the support card at once.
  - OpenAI Moderation (self-harm) runs on the server as a second check. It adds
    no new processor, since the text already goes to OpenAI for matching.
  - The matching model never decides crisis.
- **Jev (TypeSafe AI) considered and skipped.** A typed decision model that
  would fit classification and scoring, but it's early access and its claims are
  self-reported. The adapter would let it be tested later.
- **Public MCP server.** Read-only and rate-limited, so anyone can connect it
  to ChatGPT or Claude.
- **Verse of the day: 365 entries by calendar date.** Shared and cacheable,
  seeded from Holy Algorithm's devotionals, approved in the admin tool.
- **Kids art: hand-written SVG scenes.** Drafted in the Kids palette, animated
  with Reanimated, approved by the user.
- **No deadline.** Build quality over speed, in the stated order.
- **Scope kept, 2026-12-14:**
  - Kids stays in scope;
  - the MCP tools use Lamp's own names.
- **The AI returns references only.** Text always comes from validated sources
  (an invariant). The accuracy eval enforces it in CI.
- **Content: the pipeline drafts with OpenAI, the user approves in the admin tool.** Approval
  publishes a new immutable pack version.
- **Spec gaps resolved, 2026-12-14:**
  - `prompts/` (the hand-verified BSB file and a design prompt) was lost and
    is dropped. Fixture verse text comes only from pipeline output.
  - The `/v1` moments and context read routes ship in unit 7, with the
    content they serve.
  - Content drafting is its own CLI step, `lamp draft`, kept out of `lamp all`
    so `all` stays byte-reproducible and never spends on OpenAI by accident.
  - Biome is the TypeScript formatter and linter (one tool instead of
    Prettier + ESLint).
- **Spec review, 2026-12-14.**
  - The AI budget gets a hard cutoff with a keyword fallback.
  - No bot protection. Browser tools like BotID and Turnstile don't fit a native
    app or MCP callers, and App Attest would store per-install keys.
  - A crisis recall miss fails CI; the matching quality report doesn't.
  - The admin tool gets bulk approve, a pack diff, rollback and an audit log.
    All editorial content stays gated.
- **Metrics: server-side daily aggregate counters only.** No app analytics SDK,
  no identifiers, no text.
- **The privacy copy is kept.** "Everything stays on this iPhone. No account, no
  tracking." Free text is disclosed by a note under the input.
- **The crisis line is locale-aware.** The `helplines` pack is keyed by region:
  988 in the US, and findahelpline.com as the fallback.
- **iPhone only for design and testing.** The code stays cross-platform.
- **`StyleSheet` + typed theme; `expo-sqlite`.** Three themes as token sets.
- **Token changes for contrast:**
  - `text.tertiary` adjusted;
  - `accent.strong` and `danger.text` added;
  - `elevation.shadow` and `elevation.stroke` added so Dark swaps the shadow for
    a hairline.
- **Action rail at the bottom of the feed.** The verse keeps its full width, and
  the actions stay in thumb reach.

## Session Notes

- **Source datasets** (CC BY 4.0, credited):
  - Holy Algorithm Topic Index, Zenodo 25138091 (also on Hugging Face and in
    GitHub `azyryaev-ux/bible-verse-topics`, `data/`): `verse_meanings` 100
    rows, `topics` 29, `topic_verses` 510, `devotionals` 30.
  - Bible Accuracy Set: 522 rows, Zenodo 25155192.
- **MCP edge cases to test (unit 10):**
  - verse 0 (`John 3:0`) is rejected, never widened to the whole chapter;
  - an omitted verse (Acts 8:37 in BSB) is reported as omitted, never as an
    empty quote;
  - Psalm superscriptions never appear in verse 1;
  - a passage over the size limit says it was truncated;
  - crisis phrasings set `crisis: true`.
- **No design mockups.** Screens are built directly in the app from
  `ui-context.md`.
- Design example verses. Their text in tests and fixtures comes from the
  pipeline's output (the unit 3 ingest), never from a hand-kept file:
  - Philippians 4:6–7 and 4:1–9;
  - 1 Peter 5:7;
  - Psalm 34:18 and 34:12–22;
  - Lamentations 3:22–23;
  - Psalm 56:3 and Psalm 119:105;
  - Proverbs 3:5–6;
  - Matthew 11:28 and 6:34;
  - Isaiah 41:10 and 26:3.
