import { zValidator } from '@hono/zod-validator';
import { containsCrisisKeyword } from '@lamp/shared';
import { MatchRequest, MatchResponse } from '@lamp/shared/schemas';
import { Hono } from 'hono';
import { FakeAiAdapter } from '../../ai/fake';
import { OpenAiAdapter } from '../../ai/openai';
import { getDb } from '../../db/client';
import { RateLimitedError } from '../../lib/errors';
import { matchSituation } from '../../services/match';

const requests = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string): void {
  const now = Date.now();
  const current = requests.get(key);
  if (!current || current.resetAt <= now) {
    requests.set(key, { count: 1, resetAt: now + 60_000 });
    return;
  }
  if (current.count >= 30) throw new RateLimitedError('Too many match requests');
  current.count += 1;
}

export const match = new Hono().post('/', zValidator('json', MatchRequest), async (c) => {
  const input = c.req.valid('json');
  if (!containsCrisisKeyword(input.text)) checkRateLimit('server');
  const adapter = process.env.OPENAI_API_KEY ? new OpenAiAdapter() : new FakeAiAdapter();
  const result = await matchSituation(getDb(), adapter, input);
  MatchResponse.parse(result);
  c.header('Cache-Control', 'no-store');
  return c.json(result);
});
