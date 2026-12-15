import type { Context } from 'hono';
import { matchedRoutes } from 'hono/route';

/**
 * The pattern of the route that handled the request (`/v1/verses/:osis`), or null when
 * none matched. Middleware is registered for every method (`ALL`); the handler isn't.
 */
export function routePattern(c: Context): string | null {
  return matchedRoutes(c).findLast((route) => route.method !== 'ALL')?.path ?? null;
}
