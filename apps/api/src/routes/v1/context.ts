import { formatOsis, formatReference, parseOsis } from '@lamp/shared/refs';
import { ContextPack } from '@lamp/shared/schemas';
import { Hono } from 'hono';
import { getDb } from '../../db/client';
import { findCurrentPackFile } from '../../db/packs';
import { InvalidReferenceError, NotFoundError } from '../../lib/errors';

export const context = new Hono();

context.get('/context/:osis', async (c) => {
  let osis: string;
  try {
    const parsedRef = parseOsis(c.req.param('osis'));
    osis = formatOsis(parsedRef);
    if (parsedRef.start.verse === null)
      throw new InvalidReferenceError('Expected a verse reference');
  } catch {
    throw new InvalidReferenceError('Invalid OSIS reference');
  }
  const db = getDb();
  const pack = await findCurrentPackFile(db, 'context');
  if (!pack) throw new NotFoundError('No context pack is published');
  const parsed = ContextPack.safeParse(JSON.parse(pack.body));
  if (!parsed.success) throw new NotFoundError('Context pack is invalid');
  const entry = parsed.data.contexts.find((item) => item.osis === osis);
  if (!entry) throw new NotFoundError('No context for this reference');
  return c.json({
    packVersion: pack.version,
    osis,
    reference: formatReference(parseOsis(osis)),
    about: entry.about,
    ...(entry.didYouKnow ? { didYouKnow: entry.didYouKnow } : {}),
    relatedVerses: entry.relatedVerses.map((related) => ({
      osis: related,
      reference: formatReference(parseOsis(related)),
    })),
  });
});
