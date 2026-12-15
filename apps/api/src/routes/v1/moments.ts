import { zValidator } from '@hono/zod-validator';
import { MomentParam } from '@lamp/shared/schemas';
import { Hono } from 'hono';
import { getDb } from '../../db/client';
import { cachePack } from '../../lib/cache';
import { toMomentId } from '../../lib/validate';
import { getMoment, getMoments } from '../../services/packs/read';

export const moments = new Hono()
  .get('/moments', async (c) => {
    const result = await getMoments(getDb());
    cachePack(c);
    return c.json(result);
  })
  .get('/moments/:id', zValidator('param', MomentParam), async (c) => {
    const id = toMomentId(c.req.valid('param').id); // validate before touching the database
    const result = await getMoment(getDb(), id);
    cachePack(c);
    return c.json(result);
  });
