import type { ApiErrorResponse } from '@lamp/shared/schemas';
import type { Context, ErrorHandler, NotFoundHandler } from 'hono';
import { ApiError } from './errors';
import { log } from './log';
import { routePattern } from './route-pattern';
import { reportError } from './sentry';

function errorResponse(c: Context, error: ApiError) {
  const body: ApiErrorResponse = { error: { code: error.code, message: error.message } };
  c.header('Cache-Control', 'no-store');
  return c.json(body, error.status);
}

/**
 * The one place errors become responses. A typed `ApiError` keeps its status and code;
 * anything else is a 500 `internal`, logged and sent to Sentry, with no stack trace or
 * detail in the response.
 */
export const handleError: ErrorHandler = (error, c) => {
  if (error instanceof ApiError) return errorResponse(c, error);

  const route = routePattern(c) ?? 'none';
  log({ level: 'error', msg: 'unhandled error', route, error: error.name, code: errorCode(error) });
  reportError(error, route);
  const body: ApiErrorResponse = { error: { code: 'internal', message: 'Internal error' } };
  c.header('Cache-Control', 'no-store');
  return c.json(body, 500);
};

/**
 * A machine-readable code, when the error has one: a Postgres SQLSTATE (`28P01`) or a
 * Node system error (`ECONNREFUSED`). Messages aren't logged: they may carry input.
 */
function errorCode(error: Error): string | null {
  const code =
    (error as { code?: unknown }).code ?? (error.cause as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' ? code : null;
}

export const handleNotFound: NotFoundHandler = (c) => {
  const body: ApiErrorResponse = { error: { code: 'not_found', message: 'No such route' } };
  c.header('Cache-Control', 'no-store');
  return c.json(body, 404);
};
