import { Hono } from 'hono';
import { getDb } from '../../db/client';
import { cachePack } from '../../lib/cache';
import { osisParam } from '../../lib/validate';
import { getContext } from '../../services/packs/read';

export const context = new Hono().get('/context/:osis', osisParam, async (c) => {
  const { osis } = c.req.valid('param');
  const result = await getContext(getDb(), osis);
  cachePack(c);
  return c.json(result);
});
