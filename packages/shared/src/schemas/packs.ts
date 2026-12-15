import { z } from 'zod';
import { MOMENT_LIST_SIZE, MOMENTS, MomentId } from '../moments';
import { formatOsis, parseOsis } from '../refs';
import { DatasetSource } from './sources';
import { Translation } from './translation';

// The data-pack files and their manifest. The publish service validates every file
// with these before upload, and the app validates them again on download. See
// "Moments Content and Packs" in context/architecture.md.

/** The format every pack file carries; a breaking change bumps it. */
export const PACK_FORMAT = 1;

/** A canonical OSIS verse or verse range (`PHP.4.6`, `PHP.4.6-PHP.4.7`); never a chapter. */
export const VerseOsis = z.string().refine((value) => {
  try {
    const ref = parseOsis(value);
    return ref.start.verse !== null && formatOsis(ref) === value;
  } catch {
    return false;
  }
}, 'expected a canonical OSIS verse or verse range');

const Format = z.literal(PACK_FORMAT);
/** The IDs of the credited datasets a file draws on (`holy_algorithm`), from `datasets`. */
const DatasetIds = z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).min(1);
const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);

function unique(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

/** `moments.json`: every moment in chip order, each with its 12 verses in feed order. */
export const MomentsPack = z
  .strictObject({
    format: Format,
    sources: DatasetIds,
    moments: z.array(
      z.strictObject({
        id: MomentId,
        label: z.string().min(1),
        verses: z.array(VerseOsis).length(MOMENT_LIST_SIZE),
      }),
    ),
  })
  .superRefine((pack, ctx) => {
    const actual = pack.moments.map((m) => [m.id, m.label]);
    const expected = MOMENTS.map((m) => [m.id, m.label]);
    if (
      actual.length !== expected.length ||
      actual.some((entry, i) => entry[0] !== expected[i]?.[0] || entry[1] !== expected[i]?.[1])
    ) {
      ctx.addIssue({ code: 'custom', message: 'moments must be the 10 moments, in chip order' });
    }
    for (const m of pack.moments) {
      if (!unique(m.verses)) {
        ctx.addIssue({ code: 'custom', message: `${m.id}: a verse appears twice` });
      }
    }
  });
export type MomentsPack = z.infer<typeof MomentsPack>;

/** The 365 `MM-DD` dates of a common year, in order. Feb 29 reuses Feb 28. */
export const VOTD_DATES: readonly string[] = Array.from({ length: 365 }, (_, i) => {
  const date = new Date(Date.UTC(2025, 0, 1 + i));
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${month}-${day}`;
});

/** `votd.json`: one verse per calendar date, none used twice. */
export const VotdPack = z
  .strictObject({
    format: Format,
    sources: DatasetIds,
    days: z.array(z.strictObject({ date: z.string(), osis: VerseOsis })),
  })
  .superRefine((pack, ctx) => {
    const actual = pack.days.map((d) => d.date);
    if (actual.length !== VOTD_DATES.length || actual.some((date, i) => date !== VOTD_DATES[i])) {
      ctx.addIssue({ code: 'custom', message: 'days must be the 365 dates of a year, in order' });
    }
    if (!unique(pack.days.map((d) => d.osis))) {
      ctx.addIssue({ code: 'custom', message: 'a verse of the day appears twice' });
    }
  });
export type VotdPack = z.infer<typeof VotdPack>;

/** One region's crisis line. A region with no text line has no `text`. */
export const Helpline = z
  .strictObject({
    region: z.string().regex(/^[A-Z]{2}$/),
    name: z.string().min(1),
    call: z.string().min(1).optional(),
    text: z.string().min(1).optional(),
    url: z.url(),
    /** Where the entry was checked, so it can be checked again. */
    source: z.url(),
  })
  .refine((h) => h.call !== undefined || h.text !== undefined, 'a helpline needs call or text');
export type Helpline = z.infer<typeof Helpline>;

/** `helplines.json`: lines by device region, and the fallback for every other region. */
export const HelplinesPack = z
  .strictObject({
    format: Format,
    regions: z.array(Helpline),
    fallback: z.strictObject({ name: z.string().min(1), url: z.url() }),
  })
  .refine((pack) => unique(pack.regions.map((h) => h.region)), 'a region appears twice');
export type HelplinesPack = z.infer<typeof HelplinesPack>;

/** `sources.json`: the translations and credited datasets, for the app's credits screen. */
export const SourcesPack = z.strictObject({
  format: Format,
  translations: z.array(z.strictObject({ id: Translation, name: z.string().min(1) })),
  datasets: z.array(DatasetSource.omit({ files: true })).min(1),
});
export type SourcesPack = z.infer<typeof SourcesPack>;

/** `notes.json`: a short plain-language note for an approved verse. */
export const NotesPack = z.strictObject({
  format: Format,
  sources: DatasetIds,
  notes: z.array(
    z.strictObject({
      osis: VerseOsis,
      note: z.string().trim().min(1).max(500),
    }),
  ),
});
export type NotesPack = z.infer<typeof NotesPack>;

/** `context.json`: factual context for an approved verse or passage. */
export const ContextPack = z.strictObject({
  format: Format,
  sources: DatasetIds,
  contexts: z.array(
    z.strictObject({
      osis: VerseOsis,
      about: z.string().trim().min(1).max(2000),
      didYouKnow: z.string().trim().min(1).max(2000).optional(),
      relatedVerses: z.array(VerseOsis).max(8),
    }),
  ),
});
export type ContextPack = z.infer<typeof ContextPack>;

/** The files of a pack version (unit 7). Later units add notes, context, ritual and kids. */
export const PackName = z.enum(['moments', 'votd', 'helplines', 'sources', 'notes', 'context']);
export type PackName = z.infer<typeof PackName>;

/** The schema each pack file must satisfy. */
export const PACK_SCHEMAS = {
  moments: MomentsPack,
  votd: VotdPack,
  helplines: HelplinesPack,
  sources: SourcesPack,
  notes: NotesPack,
  context: ContextPack,
} as const satisfies Record<PackName, z.ZodType>;

const LEGACY_PACK_NAMES = ['moments', 'votd', 'helplines', 'sources'] as const;

/** `GET /v1/packs/manifest`, and the bundled set's `manifest.json`. */
export const PackManifest = z
  .strictObject({
    version: z.number().int().min(1),
    publishedAt: z.iso.datetime({ offset: true }),
    files: z.array(
      z.strictObject({
        name: PackName,
        url: z.url(),
        sha256: Sha256,
        bytes: z.number().int().min(1),
      }),
    ),
  })
  .refine((m) => {
    const names = m.files.map((file) => file.name).join();
    return names === PackName.options.join() || names === LEGACY_PACK_NAMES.join();
  }, 'files must match a supported pack version, in order');
export type PackManifest = z.infer<typeof PackManifest>;
