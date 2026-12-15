import { randomBytes, scryptSync } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { app } from '../app';
import { createSession, validSession, verifyAdminPassword } from './auth';

describe('admin auth', () => {
  afterEach(() => {
    delete process.env.ADMIN_PASSWORD_HASH;
    delete process.env.ADMIN_SESSION_SECRET;
  });

  it('verifies a scrypt password hash', () => {
    const salt = randomBytes(16);
    const hash = scryptSync('correct horse', salt, 32, { N: 16384, r: 8, p: 1 });
    process.env.ADMIN_PASSWORD_HASH = `scrypt$16384$8$1$${salt.toString('hex')}$${hash.toString('hex')}`;
    expect(verifyAdminPassword('correct horse')).toBe(true);
    expect(verifyAdminPassword('wrong horse')).toBe(false);
  });

  it('rejects an expired or tampered session', () => {
    process.env.ADMIN_SESSION_SECRET = 'test-session-secret';
    const session = createSession();
    expect(validSession(session)).toBe(true);
    expect(validSession(`${session.slice(0, -1)}x`)).toBe(false);
    expect(validSession(undefined)).toBe(false);
  });

  it('login requires CSRF and a valid password', async () => {
    process.env.ADMIN_SESSION_SECRET = 'test-session-secret';
    const salt = randomBytes(16);
    const hash = scryptSync('lamp-admin', salt, 32, { N: 16384, r: 8, p: 1 });
    process.env.ADMIN_PASSWORD_HASH = `scrypt$16384$8$1$${salt.toString('hex')}$${hash.toString('hex')}`;

    const login = await app.request('/admin/login');
    expect(login.status).toBe(200);
    const setCookie = login.headers.get('set-cookie') ?? '';
    const csrf = setCookie.match(/lamp_admin_csrf=([^;]+)/)?.[1];
    expect(csrf).toBeTruthy();

    const wrong = await app.request('/admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: `lamp_admin_csrf=${csrf}`,
      },
      body: `csrf=${encodeURIComponent(csrf ?? '')}&password=wrong`,
    });
    expect(wrong.status).toBe(401);

    const correct = await app.request('/admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: `lamp_admin_csrf=${csrf}`,
      },
      body: `csrf=${encodeURIComponent(csrf ?? '')}&password=lamp-admin`,
    });
    expect(correct.status).toBe(302);
    expect(correct.headers.get('set-cookie')).toContain('lamp_admin_session=');
    expect(correct.headers.get('set-cookie')).toContain('lamp_admin_csrf=;');
  });

  it('reuses the CSRF token across page loads in the same session', async () => {
    process.env.ADMIN_SESSION_SECRET = 'test-session-secret';
    const first = await app.request('/admin/login');
    const csrf = first.headers.get('set-cookie')?.match(/lamp_admin_csrf=([^;]+)/)?.[1];
    expect(csrf).toBeTruthy();

    const second = await app.request('/admin/login', {
      headers: { Cookie: `lamp_admin_csrf=${csrf}` },
    });
    expect(await second.text()).toContain(`value="${csrf}"`);
    expect(second.headers.get('set-cookie') ?? '').not.toContain('lamp_admin_csrf=');
  });
});
