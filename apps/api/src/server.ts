// Local development server only (`pnpm --filter @lamp/api dev`). Vercel uses src/index.ts.
import { serve } from '@hono/node-server';
import { app } from './app';

const port = Number(process.env.PORT ?? 3000);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Lamp API listening on http://localhost:${info.port}`);
});
