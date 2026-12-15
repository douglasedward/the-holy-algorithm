import { z } from 'zod';
import { MomentId } from '../moments';
import { VerseOsis } from './packs';
import { Translation } from './translation';

/** The `:id` path param of `GET /v1/moments/:id`. */
export const MomentParam = z.object({ id: z.string() });

/** `GET /v1/moments`: the moments of the current pack version, in chip order. */
export const MomentsResponse = z.strictObject({
  packVersion: z.number().int().min(1),
  moments: z.array(
    z.strictObject({ id: MomentId, label: z.string(), count: z.number().int().min(1) }),
  ),
});
export type MomentsResponse = z.infer<typeof MomentsResponse>;

/** `GET /v1/moments/:id`: one moment's verses, in feed order. References only, no text. */
export const MomentResponse = z.strictObject({
  packVersion: z.number().int().min(1),
  id: MomentId,
  label: z.string(),
  verses: z.array(
    z.strictObject({ osis: VerseOsis, reference: z.string(), translation: Translation }),
  ),
});
export type MomentResponse = z.infer<typeof MomentResponse>;
