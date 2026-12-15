import type { Context } from 'hono';

/**
 * The text routes' caching: a day in browsers, a week on the CDN. The text changes only
 * on a deliberate re-pin, which ends with a CDN purge (see "Data API v1" in
 * context/architecture.md). The strong ETag and the 304 come from `etag()` on the router.
 */
export const TEXT_CACHE_CONTROL =
  'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400';

export function cacheText(c: Context): void {
  c.header('Cache-Control', TEXT_CACHE_CONTROL);
}
