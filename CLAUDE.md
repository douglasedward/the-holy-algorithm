# Lamp

A backend-first Bible data platform (pipeline, versioned data API, MCP server,
evals) plus an Expo iPhone app, built on Holy Algorithm's open CC BY 4.0 data.
The spec in `context/` is the source of truth. Implement against it; don't
invent behavior.

## Always loaded

@context/ai-workflow-rules.md
@context/progress-tracker.md

## Read when the unit touches it

- `context/project-overview.md`: product scope, features and screens.
- `context/architecture.md`: stack, boundaries, storage model, `/v1/match`
  flow, and the 10 invariants. Read it before any backend unit.
- `context/code-standards.md`: conventions for TypeScript, Python, Hono, Expo,
  testing and file layout. Read it before writing code.
- `context/ui-context.md`: tokens, type scale, components and copy. Read it
  before any app unit.

## Commands

- JS/TS (from the repo root): `pnpm turbo typecheck lint test`, plus
  `pnpm exec biome ci .` for the root config files
- API locally: `pnpm --filter api dev` (port 3000, or `PORT`)
- Local Postgres: `docker compose up -d` (start Colima first); the databases
  are `lamp`, `lamp_test` (pipeline tests) and `lamp_api_test` (API tests), all
  `postgresql://lamp:lamp@localhost:5432/…`
- API route tests: set `API_TEST_DATABASE_URL` to the `lamp_api_test` URL
  (they wipe and reload it, and skip without it)
- Schema: `pnpm --filter @lamp/api db:generate` (after editing
  `src/db/schema.ts`), `pnpm --filter @lamp/api db:migrate`
- Pipeline (in `pipeline/`): `uv run ruff check`, `uv run mypy`,
  `uv run pytest` (set `TEST_DATABASE_URL` to the `lamp_test` URL to run the
  Postgres tests), `uv run lamp <step>`; steps that need `DATABASE_URL`
  (`load`, `pack`, `all`) run with `uv run --env-file .env lamp <step>`
- Text checks: `uv run lamp check-bible-db` (the committed `bible.db` matches
  the pipeline output; CI runs it) and `uv run lamp check-upstream` (helloao and
  Zenodo against the pins). To re-pin, follow `pipeline/sources/README.md`
- Drafting (costs money, never in `all`; needs `OPENAI_API_KEY`):
  `uv run --env-file .env lamp draft moments|votd [--moment ID | --month N]`
- Publish a pack version from the approved content:
  `pnpm --filter @lamp/api packs:publish` (needs `BLOB_READ_WRITE_TOKEN`; use
  the `lamp-packs-dev` store's token unless the content is approved for
  production)
- Evals: `pnpm --filter api eval` (CI gate); `pnpm --filter api eval:live`
  (manual, real models)

## Project automation

- `/unit-done`: the "Before Moving to the Next Unit" checklist, end to end.
- `/new-v1-route`: scaffold a `/v1` route with the standard handler and tests.
- `invariant-reviewer` agent: checks a diff against the architecture
  invariants.
- A PreToolUse hook blocks edits to the protected files. If it blocks you,
  stop and ask the user. Don't route around it with shell writes.
