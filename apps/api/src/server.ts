// Local development server only (`pnpm --filter @lamp/api dev`). Vercel runs dist/app.js, the
// bundle of src/app.ts that `pnpm --filter @lamp/api build` writes (see build.mjs).
import { serve } from '@hono/node-server';
import { app } from './app';

const port = Number(process.env.PORT ?? 3000);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Lamp API listening on http://localhost:${info.port}`);
});
