import { contains, parseOsis, type Ref } from '@lamp/shared/refs';
import type { ContextPack } from '@lamp/shared/schemas';

export type ContextEntry = ContextPack['contexts'][number];

/** Any cross-chapter range counts as longer than any range within one chapter. */
const CHAPTER_WEIGHT = 1000;

/** A verse or verse range, or null for a chapter or a malformed ID. */
export function parseVerseRef(osis: string): Ref | null {
  try {
    const ref = parseOsis(osis);
    return ref.start.verse === null ? null : ref;
  } catch {
    return null;
  }
}

function span(ref: Ref): number {
  return (
    (ref.end.chapter - ref.start.chapter) * CHAPTER_WEIGHT +
    ((ref.end.verse ?? 0) - (ref.start.verse ?? 0))
  );
}

/**
 * The reviewed context for a verse or range: its own entry, or else the shortest entry that
 * contains it, so a verse picked in the reader joins to the range the notes were written for.
 */
export function findContextEntry(
  pack: Pick<ContextPack, 'contexts'> | null,
  osis: string,
): ContextEntry | null {
  if (!pack) return null;
  const selection = parseVerseRef(osis);
  if (!selection) return null;

  const exact = pack.contexts.find((entry) => entry.osis === osis);
  if (exact) return exact;

  let best: { entry: ContextEntry; span: number } | null = null;
  for (const entry of pack.contexts) {
    const ref = parseVerseRef(entry.osis);
    if (!ref || !contains(ref, selection)) continue;
    const length = span(ref);
    if (!best || length < best.span) best = { entry, span: length };
  }
  return best?.entry ?? null;
}
