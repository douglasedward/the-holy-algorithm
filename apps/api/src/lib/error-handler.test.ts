import { ApiErrorResponse } from '@lamp/shared/schemas';
import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleError } from './error-handler';
import { NotFoundError } from './errors';
import { requestLog } from './request-log';

function appThatThrows(error: unknown) {
  return new Hono()
    .use(requestLog)
    .get('/boom/:id', () => {
      throw error;
    })
    .onError(handleError);
}

describe('handleError', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maps a typed error to its status and code', async () => {
    const res = await appThatThrows(new NotFoundError('PHP.4.24 is not here')).request('/boom/1');

    expect(res.status).toBe(404);
    expect(ApiErrorResponse.parse(await res.json())).toEqual({
      error: { code: 'not_found', message: 'PHP.4.24 is not here' },
    });
  });

  it('turns anything else into a bare 500 internal, with no detail or stack', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const res = await appThatThrows(new Error('connection to db.internal failed')).request(
      '/boom/1',
    );
    const text = await res.text();

    expect(res.status).toBe(500);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(ApiErrorResponse.parse(JSON.parse(text))).toEqual({
      error: { code: 'internal', message: 'Internal error' },
    });
    expect(text).not.toMatch(/db\.internal|at /);

    const lines = spy.mock.calls.map(([line]) => JSON.parse(String(line)));
    expect(lines).toEqual([
      { level: 'error', msg: 'unhandled error', route: '/boom/:id', error: 'Error', code: null },
      expect.objectContaining({ level: 'error', msg: 'request', status: 500 }),
    ]);
  });

  it('logs a database or system error code, never the message', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = Object.assign(new Error('password authentication failed for user x'), {
      code: '28P01',
    });
    await appThatThrows(error).request('/boom/1');

    const [line] = spy.mock.calls.map(([l]) => String(l));
    expect(JSON.parse(line ?? '{}')).toMatchObject({ error: 'Error', code: '28P01' });
    expect(line).not.toContain('password');
  });
});
