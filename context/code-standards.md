# Code Standards

## General

- Keep modules small and single-purpose: one component, hook, service or
  repository per file.
- Fix root causes; don't layer workarounds.
- Don't mix concerns:
  - routes and handlers wire;
  - services and features decide;
  - components render;
  - the `db/` and `data/` layers store.
- Prefer platform, Expo and standard-library features over extra dependencies.
  Add a package only when it removes real work, and note it in
  `architecture.md`.
- Don't invent product behavior. Follow `project-overview.md` and
  `ui-context.md`.

## Monorepo

- pnpm workspaces + Turborepo:
  - `apps/mobile`;
  - `apps/api`;
  - `packages/shared`;
  - `pipeline/` (Python, outside the pnpm workspace, run by its own scripts and
    by CI).
- Run tasks through Turborepo from the root: `pnpm turbo typecheck lint test`.
- Shared dependency versions live in the pnpm catalog in `pnpm-workspace.yaml`;
  packages depend on `catalog:`.
- Each package declares its own scripts (`typecheck`, `lint`, `test`, `build`)
  and its dependencies. No hoisting tricks.
- Workspace imports use the package name (`@lamp/shared`). Never import across
  apps with relative paths.
- `packages/shared` stays framework-free. No React, Hono or Node-only APIs.

## TypeScript (API, shared, mobile)

- Biome formats and lints all TypeScript (`biome check`).
- Strict mode everywhere (`"strict": true`, `noUncheckedIndexedAccess`). No
  `any`. Use explicit types, or `unknown` narrowed at the boundary.
- Model domain types once, in `packages/shared`:
  - `Translation`: `'BSB' | 'KJV' | 'WEB'`;
  - `OsisRef`: for example `PHP.4.6` or `PHP.4.6-PHP.4.7`;
  - `MomentId`: a union of the 10 moments;
  - `FeelingId`: a union of the 6 Kids feelings;
  - `ThemeName`: `'light' | 'dark' | 'kids'`;
  - pack and API payload types, inferred from zod schemas.
- Validate unknown input at its boundary before trusting it, with zod schemas
  from `packages/shared`:
  - API request bodies and query params;
  - model output;
  - data-pack JSON (on publish and in the app on download);
  - SQLite rows and Postgres rows mapped into domain types.
- References are parsed and formatted only by `@lamp/shared/refs` (and its
  Python twin `pipeline/lamp/refs.py`). Both are tested against the same
  fixture file, `fixtures/refs.json` at the repo root. It also holds the
  book table (codes, names, chapter counts, aliases), so the two copies
  can't drift.
  - Storage and transport format: OSIS-style IDs with USFM book codes (see
    "Reference IDs" in `architecture.md`).
  - Display format: `Philippians 4:6–7`, with an en dash for ranges.
  - Never build reference strings ad hoc.

## Python (pipeline)

- Python 3.12+, managed with uv (`uv sync`, `uv run`). Lockfile committed.
- ruff for lint and format; mypy in strict mode for `lamp/` and `tests/`.
- pydantic models for every external record (helloao chapters, Zenodo CSV
  rows) and for every output.
- Pipeline steps are pure functions plus thin I/O, and re-runnable:
  - the same inputs give byte-identical outputs;
  - exception: `lamp draft` and `lamp embed` call OpenAI, so they are intentionally
    non-deterministic and may produce different reports and model choices for the
    same inputs; `lamp all` never runs them;
  - the upstream files are committed under `pipeline/sources/` and pinned by
    the SHA-256 checksums recorded in `pipeline/lamp/sources.py`. `lamp ingest`
    unpacks them into `pipeline/.cache/` (gitignored) and never uses the
    network;
  - upstream records are parsed with strict pydantic models (unknown fields
    and block types fail), so a format change can't leak into verse text.
- Tests never hit the network. Upstream input for tests comes from the pinned
  cache:
  - raw helloao chapters, cut by `tests/fixtures/slice_helloao.py`;
  - the Holy Algorithm CSVs, copied byte for byte (with the versification, no
    verse text) by `tests/fixtures/write_validation_fixtures.py`.
  Golden files are reviewed pipeline output, written by
  `tests/fixtures/write_golden.py`.
- One CLI entry point: `uv run lamp <step>`, with the steps `ingest`,
  `normalize`, `validate`, `load`, `build-bible-db` and `pack`, and `all` to
  run them in order. `all` skips a step that isn't built yet and says so.
  `pack` copies the current published pack version into the app's bundled
  set; it never builds or uploads packs (the API's publish service does).
- Two checks are never part of `all` (decided 2026-12-18):
  - `uv run lamp check-bible-db` compares the committed `bible.db` with the
    normalized text, row by row. CI runs it.
  - `uv run lamp check-upstream` compares helloao and Zenodo with the pins. It
    is the only command that contacts them, and only the weekly workflow runs
    it automatically. Pull request checks never do.
- Two commands call OpenAI and are never part of `all` (decided 2026-12-14):
  they cost money and aren't deterministic, so they run only on purpose.
  - `uv run lamp embed` embeds every verse into pgvector.
  - `uv run lamp draft` drafts moments, VOTD, notes or context and writes rows with status `draft`.
    Only `lamp/draft/` (and later `lamp/embed`) imports the `openai` SDK;
    the model name and prices live in its config, and prompts are versioned
    files.
- Steps that need secrets read them from the environment. Run them with
  `uv run --env-file .env lamp <step>`; `.env` follows `pipeline/.env.example`.
- The pipeline writes Postgres rows but never creates tables: the schema and
  its migrations belong to `apps/api` (drizzle-kit). `lamp load` checks the live
  columns before it writes.
- Validation failures are reported in a machine-readable report
  (`pipeline/out/report.json`) and fail the run. Nothing is silently dropped.

## API (Hono)

- Routes live under `apps/api/src/routes/`. A handler:
  1. validates its input with zod (`@hono/zod-validator`);
  2. calls a service;
  3. sets cache headers;
  4. returns a typed response.
- Version the public API under `/v1`. Breaking changes need a new version.
- Caching:
  - read endpoints send a strong `ETag` and an explicit `Cache-Control`, and
    honor `If-None-Match` with a `304`;
  - versioned pack URLs are `immutable`;
  - the manifest is short-lived.
- `/v1/match`:
  - body `{ text: 1–500 chars, translation, region? }`;
  - rate-limited;
  - the crisis keyword check runs first and synchronously; then Moderation,
    moment classification and vector search run in parallel; the hybrid merge
    is in `services/match.ts` (see `architecture.md`);
  - model output is structured and parsed by zod; every reference is checked
    against the candidate set;
  - the response is always `{ status, crisis, moment?, references }`;
  - failures degrade, they don't throw:
    - search or scoring fails: return the curated list;
    - classification fails: `no_match`;
    - Moderation fails: crisis from the keyword list alone;
    - daily AI budget reached: no paid model calls, moment from the shared
      keyword list or `no_match`.
    `crisis` is always computed, even on `no_match`.
- AI calls go only through `apps/api/src/ai/` (the adapter interface). Services
  never import the `openai` SDK. Model names live in config, not in code.
- Every AI call sets a timeout and logs model, tokens and cost. Prompts live in
  `apps/api/src/ai/prompts/` as versioned files, and the prompt version is
  logged.
- Never return or generate verse text from model output. Text comes from the
  `verses` table only.
- Logs are structured JSON with `requestId`, route, status, latency, and
  for AI calls the model, tokens in and out, and cost in USD. Never log request
  bodies, IPs or user text.
- Errors: a typed error class per failure kind, mapped to HTTP codes in one
  error handler. No stack traces in responses.
- Admin pages are server-rendered with Hono JSX. No client framework. Every form
  posts with a CSRF token.
- Database access goes through `apps/api/src/db/` (Drizzle). No SQL strings in
  handlers. Migrations come from drizzle-kit and are committed.

## Expo / React Native (`apps/mobile`)

- Use Expo Router file-based routes under `src/app/`. A screen file is thin: it
  reads params, calls feature hooks and renders components.
- Present sheets (Note, Share, Sources) as Expo Router modal routes with the
  sheet presentation, not as hand-rolled overlays.
- Use `react-native-safe-area-context` for all insets. Never hard-code 59 or 34.
- Lists use `FlatList` or `SectionList` with stable keys. The feed uses vertical
  paging.
- Accessibility is part of done:
  - every icon-only control gets an `accessibilityLabel`;
  - controls get `accessibilityRole` and state (selected, checked, disabled);
  - touch targets are at least 44 × 44;
  - text supports Dynamic Type;
  - honor Reduce Motion (`useReducedMotion` from Reanimated).
- Keep animations on the UI thread with Reanimated. No `setInterval`-driven
  animation.
- The app holds no secrets. `EXPO_PUBLIC_API_URL` is the only public env var.
- Network calls go through `src/data/api.ts` (fetch + zod). The app calls only
  our API: the manifest, pack files and `/v1/match`.

## Styling (mobile)

- Use `StyleSheet.create` with values from `useTheme()`. No raw hex values, font
  sizes or spacing literals outside `src/theme/`.
- Text styles come from the type scale in `ui-context.md`, through a `<Text
  variant="verse.lg">` component. Don't set `fontSize` ad hoc.
- Radius and spacing come only from the scales in `ui-context.md`.
- Theme choice:
  - adult screens follow the Appearance setting (System, Light or Dark);
  - everything under the Kids route group is wrapped in the `kids` theme.
- No gradients behind text, no blur or glass, no emoji in the adult UI.

## Data and Storage

- **Server:** only `apps/api/src/db/` talks to Postgres. Only `pipeline/` writes
  the verse tables. Content tables are written by the pipeline (as drafts) and
  by the admin publish flow.
- **Mobile:** only `src/data/` talks to SQLite.
  - `bible.ts` reads `bible.db`;
  - `user.ts` opens `lamp.db` and handles saves, notes and settings;
  - `ritual.ts` handles finished ritual days and their thoughts;
  - `migrations.ts` holds the `lamp.db` migrations;
  - `packs.ts` handles the cached pack set and sync.
- Run user-database migrations on startup, in order, with a schema version
  table.
- `bible.db` is read-only, replaced only by rebuilding it with the pipeline.
- Store OSIS references and IDs, not copies of verse text. Render text from
  `bible.db` in the current translation.
- Pack sync:
  1. fetch the manifest;
  2. if its version differs, download the files and validate them with zod;
  3. swap them in a single transaction.
  On any failure, keep the current pack.
- "Erase all my data" deletes `lamp.db`, clears settings, clears the widget's
  App Group storage and cancels scheduled notifications, then returns to
  onboarding.

## Testing

- **Shared:** reference parsing and formatting, against the shared fixture also
  used by pytest.
- **Pipeline (pytest):**
  - per-step unit tests;
  - a golden test that a known chapter (Philippians 4, all three translations)
    produces exact text;
  - a test that every Holy Algorithm `topic_verses` row resolves or is listed
    in the report;
  - Postgres tests (`lamp load`) against `TEST_DATABASE_URL`, a database they
    may wipe, with the committed drizzle migrations applied. Locally that's the
    `lamp_test` database from `docker-compose.yml`; in CI, a service container
    with the same image. Without it they're skipped, with the reason shown.
- **API (Vitest):**
  - handlers tested with Hono's `app.request()` against a test database (a Neon
    branch or local Postgres);
  - cache headers and `304` behavior;
  - `/v1/match` with a fake AI adapter: Moderation flags, a failed search
    (curated list still returned), invalid model output and invented
    references (both must be dropped), and the budget cutoff.
- **Evals (`pnpm --filter @lamp/api eval`, in CI):**
  - accuracy gate: the Holy Algorithm Bible Accuracy Set against the API and
    MCP tools; it validates exact source row counts, normalized quote and
    misread text, nonexistent references, lookup accuracy and saying
    verification. Any misquote or invented reference fails CI.
    ASV rows are reported and skipped because Lamp supports BSB, KJV and WEB.
    Imported originals stay unchanged; separately approved corrections live in
    `apps/api/eval/errata.json`.
  - crisis recall gate: crisis phrasings that must always set `crisis: true`
    (the shared keyword fallback with fake AI calls); any miss fails CI;
  - matching quality report: labeled sample texts with expected moments;
    reported, never failing CI, using the zero-budget keyword fallback.
  - CI is advisory: a red check doesn't stop a merge or a deploy, so look at the
    checks before merging.
  - CI requires `API_TEST_DATABASE_URL`; the runner refuses `DATABASE_URL`
    fallback, removes `OPENAI_API_KEY` and sets `AI_DAILY_BUDGET_USD=0`.
    A missing fixture fails the run.
- **Mobile (jest-expo + React Native Testing Library):**
  - pure logic: the `verse.xl` / `verse.lg` choice at 120 characters, the crisis
    keyword fallback, the days-this-month count, pack validation;
  - core flows: chip to feed, save, note, offline input state.
- Tests never call the real OpenAI APIs; use the fake adapter. A separate,
  manual `pnpm --filter api eval:live` runs against the real models.

## File Organization

```
apps/
  api/
    src/
      routes/v1/     passages, verses, moments, packs, match, sources
      mcp/           MCP server + tools
      admin/         Hono JSX pages, auth, publish
      services/      business logic
      ai/            adapter interface, OpenAI implementation, prompts
      db/            Drizzle schema, queries, migrations
      content/       hand-entered content (helplines), validated at publish
      lib/           logging, errors, cache headers, cost
    scripts/         CLI entry points (packs:publish)
    eval/            accuracy eval runner + fixtures
  mobile/
    src/
      app/           routes: (tabs)/ for Today, Bible and Saved; onboarding/,
                     moment/[id], ritual/, kids/, settings, modal sheets
      features/<feature>/
      components/    shared design-system components (see ui-context.md)
      theme/         tokens.ts, ThemeProvider.tsx, useTheme.ts, typography
      data/          SQLite setup, migrations, repositories, api client, packs
      lib/           pure helpers (dates, text-length rules)
    assets/          fonts, bible.db, bundled pack set, illustrations, icons
    targets/widget/  SwiftUI WidgetKit extension (@bacons/apple-targets)
packages/
  shared/            types, refs (OSIS), zod schemas, crisis keyword list
fixtures/            cross-language fixtures (refs.json), read by Vitest and pytest
pipeline/
  lamp/              steps, refs.py, models
  tests/
  pyproject.toml, uv.lock
```
