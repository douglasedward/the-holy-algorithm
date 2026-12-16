import { Hono } from 'hono';
import { etag } from 'hono/etag';
import { context } from './context';
import { match } from './match';
import { moments } from './moments';
import { packs } from './packs';
import { passages } from './passages';
import { sources } from './sources';
import { verses } from './verses';

/**
 * The public read API. Every successful read gets a strong ETag (a hash of the body) and
 * answers a matching If-None-Match with a 304; error responses get neither.
 */
export const v1 = new Hono()
  .use(etag())
  .route('/', verses)
  .route('/', passages)
  .route('/', sources)
  .route('/', packs)
  .route('/', moments);
v1.route('/match', match);
v1.route('/', context);
