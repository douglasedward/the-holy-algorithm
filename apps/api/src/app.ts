import { Hono } from 'hono';
import { admin } from './admin/routes';
import { handleError, handleNotFound } from './lib/error-handler';
import { requestLog } from './lib/request-log';
import { initSentry } from './lib/sentry';
import { mcp } from './mcp/server';
import { v1 } from './routes/v1';

initSentry();

export const app = new Hono();

app.use(requestLog);
app.get('/', (c) => c.json({ name: 'Lamp API', status: 'ok' }));
app.route('/v1', v1);
app.route('/admin', admin);
app.route('/mcp', mcp);
app.notFound(handleNotFound);
app.onError(handleError);

// Vercel runs this default export from dist/app.js, the bundle build.mjs makes of this file.
export default app;
