import * as Sentry from '@sentry/node';
import { waitUntil } from '@vercel/functions';

let enabled = false;

/**
 * Error tracking for 5xx errors only, with no request data (invariant 3): no default
 * integrations, no tracing, no headers, cookies, bodies, query strings or user, and the
 * event's request and user are dropped before sending. Off without `SENTRY_DSN`.
 */
export function initSentry(): void {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn || enabled) return;
  Sentry.initWithoutDefaultIntegrations({
    dsn,
    environment: process.env.VERCEL_ENV ?? 'development',
    enableOpenTelemetrySetup: false,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    beforeSend(event) {
      delete event.request;
      delete event.user;
      return event;
    },
  });
  enabled = true;
}

/** Reports an unexpected error; on Vercel the instance stays up until it's sent. */
export function reportError(error: unknown, route: string): void {
  if (!enabled) return;
  Sentry.captureException(error, { tags: { route } });
  waitUntil(Sentry.flush(2_000));
}
