import { z } from 'zod';
import { MomentId } from '../moments';
import { Translation } from './translation';

export const MatchRequest = z.object({
  text: z.string().trim().min(1).max(500),
  translation: Translation,
  region: z.string().trim().min(2).max(8).optional(),
});
export type MatchRequest = z.infer<typeof MatchRequest>;

export const MatchResponse = z.object({
  status: z.enum(['ok', 'no_match']),
  crisis: z.boolean(),
  moment: MomentId.optional(),
  references: z.array(
    z.object({
      osis: z.string(),
      reference: z.string(),
      translation: Translation,
    }),
  ),
});
export type MatchResponse = z.infer<typeof MatchResponse>;
