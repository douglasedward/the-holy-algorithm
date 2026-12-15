import { z } from 'zod';

/** The error codes of the public API. See "Data API v1" in context/architecture.md. */
export const ApiErrorCode = z.enum([
  'invalid_reference',
  'not_a_verse',
  'invalid_translation',
  'invalid_moment',
  'rate_limited',
  'not_found',
  'internal',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;

/** Every error response: `{ error: { code, message } }`, never a stack trace. */
export const ApiErrorResponse = z.strictObject({
  error: z.strictObject({ code: ApiErrorCode, message: z.string() }),
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponse>;
