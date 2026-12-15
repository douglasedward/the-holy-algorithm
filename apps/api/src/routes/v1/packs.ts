import { Hono } from 'hono';
import { getDb } from '../../db/client';
import { cachePack } from '../../lib/cache';
import { getManifest } from '../../services/packs/read';

export const packs = new Hono().get('/packs/manifest', async (c) => {
  const result = await getManifest(getDb());
  cachePack(c);
  return c.json(result);
});
