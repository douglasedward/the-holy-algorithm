import { zValidator } from '@hono/zod-validator';
import { containsCrisisKeyword } from '@lamp/shared';
import { MatchRequest, MatchResponse } from '@lamp/shared/schemas';
import { Hono } from 'hono';
import { FakeAiAdapter } from '../../ai/fake';
import { OpenAiAdapter } from '../../ai/openai';
import { getDb } from '../../db/client';
import { checkMatchRateLimit } from '../../lib/match-rate-limit';
import { matchSituation } from '../../services/match';

export const match = new Hono().post('/', zValidator('json', MatchRequest), async (c) => {
  const input = c.req.valid('json');
  if (!containsCrisisKeyword(input.text)) checkMatchRateLimit('server');
  const adapter = process.env.OPENAI_API_KEY ? new OpenAiAdapter() : new FakeAiAdapter();
  const result = await matchSituation(getDb(), adapter, input);
  MatchResponse.parse(result);
  c.header('Cache-Control', 'no-store');
  return c.json(result);
});
