---
name: new-v1-route
description: Scaffold a Lamp public read endpoint under apps/api/src/routes/v1 with the project's handler pattern (zod validation, service call, ETag/Cache-Control, 304) and its Vitest tests. Use it when adding a /v1 route or when an MCP tool needs a matching service.
---

# /new-v1-route <name> <path>

Example: `/new-v1-route passages /v1/passages/:osis`.

Before writing anything:

1. Confirm that the route is defined in `context/architecture.md` or
   `context/progress-tracker.md`. If it isn't, stop: add it as an open
   question rather than inventing it.
2. Read the "API (Hono)" and "Testing" sections of `context/code-standards.md`.
3. Look at an existing route in `apps/api/src/routes/v1/` and match it
   exactly. The templates below are the fallback for the first route. Once
   routes exist, the existing code wins over these templates.
4. Check the current Hono and `@hono/zod-validator` APIs through context7.
   Don't rely on memory for these.

## Files to produce

| File | Role |
| ---- | ---- |
| `packages/shared/src/schemas/<name>.ts` | zod request and response schemas, and the inferred types |
| `apps/api/src/services/<name>.ts` | business logic; DB access only through `apps/api/src/db/` |
| `apps/api/src/routes/v1/<name>.ts` | thin handler: validate, call the service, set cache headers, return |
| `apps/api/src/routes/v1/<name>.test.ts` | Vitest using `app.request()` |

Mount the route in the v1 router. If the route has an MCP twin, the MCP tool
calls the **same service**, with no separate data access.

## Handler template

```ts
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { PassageParams, PassageQuery } from '@lamp/shared/schemas/passages';
import { getPassage } from '../../services/passages';
import { setCache } from '../../lib/cache';

export const passages = new Hono().get(
  '/passages/:osis',
  zValidator('param', PassageParams),
  zValidator('query', PassageQuery),
  async (c) => {
    const { osis } = c.req.valid('param');
    const { translation } = c.req.valid('query');
    const result = await getPassage(osis, translation); // throws typed errors → central handler
    setCache(c, { maxAge: 86400 }); // explicit Cache-Control; ETag + 304 via lib/cache or hono/etag
    return c.json(result);
  },
);
```

Rules the handler must follow:
- no SQL in the handler;
- no try/catch that swallows errors, and no stack traces in responses;
- never log the request body.
- Every verse in the response carries its OSIS ref and translation label.
- Verse text comes from the `verses` table only.

## Test template (required cases)

```ts
import { describe, it, expect } from 'vitest';
import { app } from '../../app';

describe('GET /v1/passages/:osis', () => {
  it('returns the passage with ref and translation', async () => { /* 200 + body shape via the zod schema */ });
  it('sets a strong ETag and explicit Cache-Control', async () => { /* headers present */ });
  it('answers 304 to a matching If-None-Match', async () => {
    const first = await app.request('/v1/passages/PHP.4.6?translation=BSB');
    const etag = first.headers.get('etag')!;
    const second = await app.request('/v1/passages/PHP.4.6?translation=BSB', {
      headers: { 'If-None-Match': etag },
    });
    expect(second.status).toBe(304);
  });
  it('rejects invalid params with 400', async () => { /* bad OSIS, bad translation */ });
  it('returns 404 for an unknown reference', async () => { /* typed NotFound error */ });
});
```

Tests run against the test database (a Neon branch or local Postgres). Copy
any verse text used in assertions from pipeline output, never from memory.

## Finish

1. Run `pnpm --filter api typecheck lint test`.
2. `curl -i` the route locally to show the headers and the 304.
3. Update the public API list in `context/architecture.md` if the surface
   changed.
