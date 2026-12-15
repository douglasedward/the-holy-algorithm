import { Hono } from 'hono';
import { getDb } from '../../db/client';
import { cacheText } from '../../lib/cache';
import { getSources } from '../../services/sources';

export const sources = new Hono().get('/sources', async (c) => {
  const result = await getSources(getDb());
  cacheText(c);
  return c.json(result);
});
