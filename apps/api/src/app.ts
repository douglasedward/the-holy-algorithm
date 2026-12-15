import { Hono } from 'hono';
import { handleError, handleNotFound } from './lib/error-handler';
import { requestLog } from './lib/request-log';
import { initSentry } from './lib/sentry';
import { v1 } from './routes/v1';

initSentry();

export const app = new Hono();

app.use(requestLog);
app.get('/', (c) => c.json({ name: 'Lamp API', status: 'ok' }));
app.route('/v1', v1);
app.notFound(handleNotFound);
app.onError(handleError);

// Vercel's entry point: it runs the default export of src/app.ts, the first file it looks
// for. See "Stack" in context/architecture.md.
export default app;
