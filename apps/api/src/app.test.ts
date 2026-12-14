import { describe, expect, it } from 'vitest';
import { app } from './app';

describe('GET /', () => {
  it('answers with the service name and status', async () => {
    const res = await app.request('/');

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^application\/json/);
    expect(await res.json()).toEqual({ name: 'Lamp API', status: 'ok' });
  });

  it('answers 404 for an unknown route', async () => {
    const res = await app.request('/nope');

    expect(res.status).toBe(404);
  });
});
