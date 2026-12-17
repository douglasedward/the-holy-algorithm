import type { VotdPack } from '@lamp/shared/schemas';

export function getVotdOsis(pack: Pick<VotdPack, 'days'> | null, date = new Date()): string | null {
  if (!pack) return null;

  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const dateKey = month === '02' && day === '29' ? '02-28' : `${month}-${day}`;

  return pack.days.find((entry) => entry.date === dateKey)?.osis ?? null;
}
