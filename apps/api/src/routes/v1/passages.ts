import { Hono } from 'hono';
import { getDb } from '../../db/client';
import { cacheText } from '../../lib/cache';
import { osisParam, toRef, translationQuery } from '../../lib/validate';
import { getPassage } from '../../services/passages';

export const passages = new Hono().get(
  '/passages/:osis',
  osisParam,
  translationQuery,
  async (c) => {
    const { osis } = c.req.valid('param');
    const { translation } = c.req.valid('query');
    const ref = toRef(osis); // validate before touching the database
    const result = await getPassage(getDb(), ref, translation);
    cacheText(c);
    return c.json(result);
  },
);
