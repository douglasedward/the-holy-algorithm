import { describe, expect, it } from 'vitest';
import { EditSchema } from './routes';

describe('admin edit form', () => {
  it('accepts a maximum-length context payload', () => {
    const payload = JSON.stringify(
      {
        about: 'a'.repeat(2000),
        didYouKnow: 'd'.repeat(2000),
        relatedVerses: [],
      },
      null,
      2,
    );
    const result = EditSchema.safeParse({
      csrf: 'csrf-token',
      osis: 'PHP.4.6',
      rationale: 'Test edit',
      payload,
    });

    expect(payload.length).toBeGreaterThan(4000);
    expect(result.success).toBe(true);
  });
});
