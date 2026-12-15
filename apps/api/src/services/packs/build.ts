import { MOMENTS, MomentId } from '@lamp/shared/moments';
import {
  type ContextPack,
  type HelplinesPack,
  type MomentsPack,
  type NotesPack,
  PACK_FORMAT,
  PACK_SCHEMAS,
  type PackName,
  type SourcesPack,
  Translation,
  VOTD_DATES,
  type VotdPack,
} from '@lamp/shared/schemas';
import { z } from 'zod';
import type { ApprovedRow } from '../../db/packs';

// Builds a pack version's files from the approved content: pure, so the same content always
// gives the same bytes. See "Moments Content and Packs" in context/architecture.md.

/** The dataset every drafted reference comes from (`datasets.id`). */
export const HOLY_ALGORITHM = 'holy_algorithm';

/** The content isn't ready to publish; nothing was uploaded. */
export class PublishError extends Error {
  override readonly name = 'PublishError';
  constructor(readonly problems: string[]) {
    super(`can't publish: ${problems.join('; ')}`);
  }
}

export interface PackContent {
  momentVerses: ApprovedRow[];
  votd: ApprovedRow[];
  notes: ApprovedRow[];
  contexts: ApprovedRow[];
  translations: { id: string; name: string }[];
  datasets: SourcesPack['datasets'];
  helplines: Omit<HelplinesPack, 'format'>;
}

const NotePayload = z.strictObject({ note: z.string().trim().min(1).max(500) });
const ContextPayload = z.strictObject({
  about: z.string().trim().min(1).max(2000),
  didYouKnow: z.string().trim().min(1).max(2000).optional(),
  relatedVerses: z.array(z.string()).max(8),
});

export interface PackFile {
  name: PackName;
  body: string;
}

function moments(rows: ApprovedRow[], problems: string[]): MomentsPack['moments'] {
  const byMoment = new Map<string, ApprovedRow[]>();
  for (const row of rows) {
    if (!MomentId.safeParse(row.groupKey).success) {
      problems.push(`${row.groupKey} isn't a moment`);
      continue;
    }
    byMoment.set(row.groupKey, [...(byMoment.get(row.groupKey) ?? []), row]);
  }
  return MOMENTS.map((m) => {
    const verses = byMoment.get(m.id) ?? [];
    if (verses.length !== 12) {
      problems.push(`${m.id} has ${verses.length} approved verses, needs 12`);
    }
    return { id: m.id, label: m.label, verses: verses.map((v) => v.osis) };
  });
}

function votd(rows: ApprovedRow[], problems: string[]): VotdPack['days'] {
  const byDate = new Map(rows.map((r) => [r.itemKey, r.osis]));
  const missing = VOTD_DATES.filter((date) => !byDate.has(date));
  if (missing.length > 0) {
    const shown = missing.slice(0, 5).join(', ');
    const more = missing.length > 5 ? ` and ${missing.length - 5} more` : '';
    problems.push(`no approved verse of the day for ${shown}${more}`);
  }
  return VOTD_DATES.flatMap((date) => {
    const osis = byDate.get(date);
    return osis ? [{ date, osis }] : [];
  });
}

function notes(rows: ApprovedRow[], problems: string[]): NotesPack['notes'] {
  return rows.map((row) => {
    const payload = NotePayload.safeParse(row.payload);
    if (!payload.success) {
      problems.push(`${row.osis} note payload is invalid`);
      return { osis: row.osis, note: '' };
    }
    return { osis: row.osis, note: payload.data.note };
  });
}

function contexts(rows: ApprovedRow[], problems: string[]): ContextPack['contexts'] {
  return rows.map((row) => {
    const payload = ContextPayload.safeParse(row.payload);
    if (!payload.success) {
      problems.push(`${row.osis} context payload is invalid`);
      return { osis: row.osis, about: '', relatedVerses: [] };
    }
    return { osis: row.osis, ...payload.data };
  });
}

function serialize(name: PackName, value: unknown, problems: string[]): PackFile {
  const result = PACK_SCHEMAS[name].safeParse(value);
  if (!result.success) {
    problems.push(`${name}.json: ${result.error.issues.map((i) => i.message).join(', ')}`);
  }
  return { name, body: `${JSON.stringify(result.data ?? value, null, 2)}\n` };
}

/** Every pack file, in manifest order, or a PublishError listing everything missing. */
export function buildPacks(content: PackContent): PackFile[] {
  const problems: string[] = [];
  if (!content.datasets.some((d) => d.id === HOLY_ALGORITHM)) {
    problems.push(`the ${HOLY_ALGORITHM} credit isn't loaded (run lamp load)`);
  }
  const sources = [HOLY_ALGORITHM];
  const momentList = moments(content.momentVerses, problems);
  const days = votd(content.votd, problems);
  const noteList = notes(content.notes ?? [], problems);
  const contextList = contexts(content.contexts ?? [], problems);
  if (problems.length > 0) throw new PublishError(problems);

  const files = [
    serialize('moments', { format: PACK_FORMAT, sources, moments: momentList }, problems),
    serialize('votd', { format: PACK_FORMAT, sources, days }, problems),
    serialize('helplines', { format: PACK_FORMAT, ...content.helplines }, problems),
    serialize(
      'sources',
      {
        format: PACK_FORMAT,
        translations: content.translations.map((t) => ({
          id: Translation.parse(t.id),
          name: t.name,
        })),
        datasets: content.datasets,
      },
      problems,
    ),
    serialize('notes', { format: PACK_FORMAT, sources, notes: noteList }, problems),
    serialize('context', { format: PACK_FORMAT, sources, contexts: contextList }, problems),
  ];
  if (problems.length > 0) throw new PublishError(problems);
  return files;
}
