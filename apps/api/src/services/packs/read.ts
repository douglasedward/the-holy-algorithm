import type { MomentId } from '@lamp/shared/moments';
import { formatOsis, formatReference, parseOsis } from '@lamp/shared/refs';
import {
  ContextPack,
  type MomentResponse,
  MomentsPack,
  type MomentsResponse,
  PackManifest,
  PackName,
} from '@lamp/shared/schemas';
import type { Queryable } from '../../db/client';
import { findCurrentPack, findCurrentPackFile, findPackFiles } from '../../db/packs';
import { InvalidReferenceError, NotFoundError } from '../../lib/errors';
import { toRef } from '../../lib/validate';

// The read routes serve the current published version, so the API and the app always
// agree, and a rollback (unit 8) moves them together.

const NOTHING_PUBLISHED = 'No pack has been published';

/** `GET /v1/packs/manifest`: the current version and its files, in manifest order. */
export async function getManifest(db: Queryable): Promise<PackManifest> {
  const current = await findCurrentPack(db);
  if (!current) throw new NotFoundError(NOTHING_PUBLISHED);
  const files = await findPackFiles(db, current.version);
  const order = PackName.options as readonly string[];
  files.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  return PackManifest.parse({
    version: current.version,
    publishedAt: current.publishedAt.toISOString(),
    files,
  });
}

async function currentMoments(db: Queryable): Promise<{ version: number; pack: MomentsPack }> {
  const file = await findCurrentPackFile(db, 'moments');
  if (!file) throw new NotFoundError(NOTHING_PUBLISHED);
  return { version: file.version, pack: MomentsPack.parse(JSON.parse(file.body)) };
}

/** `GET /v1/moments`: the moments in chip order, with their verse counts. */
export async function getMoments(db: Queryable): Promise<MomentsResponse> {
  const { version, pack } = await currentMoments(db);
  return {
    packVersion: version,
    moments: pack.moments.map((m) => ({ id: m.id, label: m.label, count: m.verses.length })),
  };
}

/** `GET /v1/moments/:id`: one moment's verses in feed order, as references only. */
export async function getMoment(db: Queryable, id: MomentId): Promise<MomentResponse> {
  const { version, pack } = await currentMoments(db);
  const moment = pack.moments.find((m) => m.id === id);
  if (!moment) throw new NotFoundError(`Moment ${id} isn't in pack ${version}`);
  return {
    packVersion: version,
    id: moment.id,
    label: moment.label,
    verses: moment.verses.map((osis) => ({
      osis,
      reference: formatReference(parseOsis(osis)),
      translation: 'BSB' as const,
    })),
  };
}

export async function getContext(db: Queryable, input: string) {
  const ref = toRef(input);
  if (ref.start.verse === null) {
    throw new InvalidReferenceError('Expected a verse reference');
  }
  const osis = formatOsis(ref);
  const pack = await findCurrentPackFile(db, 'context');
  if (!pack) throw new NotFoundError('No context pack is published');
  const parsed = ContextPack.safeParse(JSON.parse(pack.body));
  if (!parsed.success) throw new NotFoundError('Context pack is invalid');
  const entry = parsed.data.contexts.find((item) => item.osis === osis);
  if (!entry) throw new NotFoundError('No context for this reference');
  return {
    packVersion: pack.version,
    osis,
    reference: formatReference(ref),
    about: entry.about,
    ...(entry.didYouKnow ? { didYouKnow: entry.didYouKnow } : {}),
    relatedVerses: entry.relatedVerses.map((related) => ({
      osis: related,
      reference: formatReference(parseOsis(related)),
    })),
  };
}
