import { describe, expect, it } from 'vitest';
// The cross-language fixture, also read by pipeline/tests/test_moments.py.
import fixture from '../../../fixtures/moments.json' with { type: 'json' };
import { MOMENTS, MomentId } from './moments';

describe('MOMENTS', () => {
  it('matches the shared fixture, in order', () => {
    expect(MOMENTS).toEqual(fixture.moments);
  });

  it('lists every MomentId once', () => {
    expect(MOMENTS.map((m) => m.id)).toEqual(MomentId.options);
  });
});
