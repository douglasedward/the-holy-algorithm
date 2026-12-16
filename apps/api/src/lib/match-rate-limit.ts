import { RateLimitedError } from './errors';

const requests = new Map<string, { count: number; resetAt: number }>();

export function checkMatchRateLimit(key: string): void {
  const now = Date.now();
  const current = requests.get(key);
  if (!current || current.resetAt <= now) {
    requests.set(key, { count: 1, resetAt: now + 60_000 });
    return;
  }
  if (current.count >= 30) throw new RateLimitedError('Too many match requests');
  current.count += 1;
}
