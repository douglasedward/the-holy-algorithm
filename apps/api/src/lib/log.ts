/**
 * One structured JSON line on stdout, which Vercel's log drain collects. Never pass
 * request bodies, headers, IPs or user text (invariant 3).
 */
export function log(
  entry: { level: 'info' | 'warn' | 'error'; msg: string } & Record<string, unknown>,
) {
  console.log(JSON.stringify(entry));
}
