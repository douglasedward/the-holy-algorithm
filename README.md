# Lamp

Lamp is a spec-driven, backend-first Bible data platform with an Expo iPhone app.

## How it runs

- The pipeline ingests and validates Bible text, writes Postgres and `bible.db`,
  and publishes packs. It lives in `pipeline/`; run steps with
  `uv run lamp <step>`.
- The API is Hono on Vercel. It serves `/v1/*`, `/mcp`, the admin tool and
  immutable pack files. Run it locally with
  `pnpm --filter @lamp/api dev`.
- The public API root (`GET /`) is the uptime probe. It returns
  `{ "name": "Lamp API", "status": "ok" }`; configure an external uptime
  monitor to alert on non-200 responses or sustained latency.
- Sentry receives unexpected 5xx errors only. Set `SENTRY_DSN` in the API
  environment. Configure an error-rate alert for sustained 5xx responses;
  request bodies, headers, IPs and user text are not sent.
- `/v1/match` writes aggregate AI usage only to `counters_daily`: call count,
  input, cached input, cache-write and output tokens, cost in micro-USD and
  budget reservations. There are no user identifiers or free text.
- Inspect one UTC day with
  `pnpm --filter @lamp/api costs:dashboard [YYYY-MM-DD]`. It reads
  `DATABASE_URL` and defaults to the current UTC day.

## Validation

From the repository root:

```sh
pnpm turbo typecheck lint test
pnpm exec biome ci .
```

For the pipeline:

```sh
cd pipeline
uv run ruff check
uv run mypy
uv run pytest
```
