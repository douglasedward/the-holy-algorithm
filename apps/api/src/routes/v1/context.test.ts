import { describe, expect, it } from 'vitest';
import { app } from '../../app';

describe('GET /v1/context/:osis', () => {
  it('rejects a chapter as not a verse reference', async () => {
    const response = await app.request('/v1/context/PSA.34');
    expect(response.status).toBe(400);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});
