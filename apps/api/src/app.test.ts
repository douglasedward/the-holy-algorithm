import { ApiErrorResponse } from '@lamp/shared/schemas';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from './app';

describe('GET /', () => {
  it('answers with the service name and status', async () => {
    const res = await app.request('/');

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^application\/json/);
    expect(await res.json()).toEqual({ name: 'Lamp API', status: 'ok' });
  });
});

describe('an unknown route', () => {
  it('answers 404 not_found in the error envelope, uncached', async () => {
    const res = await app.request('/nope');

    expect(res.status).toBe(404);
    expect(ApiErrorResponse.parse(await res.json()).error.code).toBe('not_found');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});

describe('request IDs and logs', () => {
  afterEach(() => vi.restoreAllMocks());

  function logLines(spy: { mock: { calls: unknown[][] } }) {
    return spy.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);
  }

  it('gives every request its own ID, ignoring the caller’s', async () => {
    const res = await app.request('/', { headers: { 'X-Request-Id': 'chosen-by-caller' } });
    const id = res.headers.get('x-request-id');

    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(id).not.toBe('chosen-by-caller');
  });

  it('logs one line per request: ID, route pattern, path, status, latency', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const res = await app.request('/nope?secret=1', {
      headers: { 'X-Forwarded-For': '203.0.113.7', 'User-Agent': 'test' },
    });

    const [line, ...rest] = logLines(spy);
    expect(rest).toEqual([]);
    expect(line).toEqual({
      level: 'info',
      msg: 'request',
      requestId: res.headers.get('x-request-id'),
      method: 'GET',
      route: null,
      path: '/nope',
      status: 404,
      latencyMs: expect.any(Number),
    });
    // No query string, IP or headers.
    expect(JSON.stringify(line)).not.toMatch(/secret|203\.0\.113\.7|test/);
  });

  it('logs the matched route’s pattern, not the path', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    await app.request('/v1/verses/Phil.4.6');

    expect(logLines(spy)[0]).toMatchObject({
      route: '/v1/verses/:osis',
      path: '/v1/verses/Phil.4.6',
      status: 400,
    });
  });
});
