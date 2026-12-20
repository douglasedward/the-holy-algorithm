/** A local day key (`2026-12-19`) as "December 19", with the year when it isn't this year. */
export function formatDay(dateKey: string, now = new Date()): string {
  const [year = 0, month = 1, day = 1] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    ...(year !== now.getFullYear() && { year: 'numeric' }),
  });
}
