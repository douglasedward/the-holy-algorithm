import type { Context, Next } from 'hono';
import { log } from './log';
import { routePattern } from './route-pattern';

/**
 * Gives each request its own ID (returned as `X-Request-Id`; a caller's own is ignored)
 * and logs one line when it's done: the ID, the method, the route pattern, the path, the
 * status and the latency. No IPs, no headers, no query strings, no bodies.
 */
export async function requestLog(c: Context, next: Next): Promise<void> {
  const requestId = crypto.randomUUID();
  const started = performance.now();
  c.header('X-Request-Id', requestId);
  await next();
  const status = c.res.status;
  log({
    level: status >= 500 ? 'error' : 'info',
    msg: 'request',
    requestId,
    method: c.req.method,
    route: routePattern(c),
    path: c.req.path,
    status,
    latencyMs: Math.round(performance.now() - started),
  });
}
