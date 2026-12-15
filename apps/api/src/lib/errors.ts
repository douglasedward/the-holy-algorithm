import type { ApiErrorCode } from '@lamp/shared/schemas';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/**
 * A failure the API reports to the caller. One subclass per kind; the error handler maps
 * each to its status and `{ error: { code, message } }`. Anything else is a 500.
 */
export abstract class ApiError extends Error {
  abstract readonly status: ContentfulStatusCode;
  abstract readonly code: ApiErrorCode;
}

/** Not a canonical OSIS ID, an unknown book, a chapter or verse out of range, verse 0. */
export class InvalidReferenceError extends ApiError {
  override readonly name = 'InvalidReferenceError';
  readonly status = 400;
  readonly code = 'invalid_reference';
}

/** A range or chapter sent to `/v1/verses`. */
export class NotAVerseError extends ApiError {
  override readonly name = 'NotAVerseError';
  readonly status = 400;
  readonly code = 'not_a_verse';
}

export class InvalidTranslationError extends ApiError {
  override readonly name = 'InvalidTranslationError';
  readonly status = 400;
  readonly code = 'invalid_translation';
}

/** A moment ID that isn't one of the 10 moments. */
export class InvalidMomentError extends ApiError {
  override readonly name = 'InvalidMomentError';
  readonly status = 400;
  readonly code = 'invalid_moment';
}

/** Too many free-text match requests from this server instance. */
export class RateLimitedError extends ApiError {
  override readonly name = 'RateLimitedError';
  readonly status = 429;
  readonly code = 'rate_limited';
}

/** A valid ID whose verse or chapter isn't in the text (`PHP.4.24`), or an unknown route. */
export class NotFoundError extends ApiError {
  override readonly name = 'NotFoundError';
  readonly status = 404;
  readonly code = 'not_found';
}
