import type { VotdPack } from '@lamp/shared/schemas';

/** The local calendar day, as `2026-12-19`. */
export function localDateKey(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getVotdOsis(pack: Pick<VotdPack, 'days'> | null, date = new Date()): string | null {
  if (!pack) return null;

  const monthDay = localDateKey(date).slice(5);
  const dateKey = monthDay === '02-29' ? '02-28' : monthDay;

  return pack.days.find((entry) => entry.date === dateKey)?.osis ?? null;
}
