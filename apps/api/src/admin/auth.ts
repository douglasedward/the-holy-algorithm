import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';

const SESSION_COOKIE = 'lamp_admin_session';
const CSRF_COOKIE = 'lamp_admin_csrf';
const SESSION_SECONDS = 60 * 60;

function secret(): string {
  const value = process.env.ADMIN_SESSION_SECRET;
  if (!value) throw new Error('ADMIN_SESSION_SECRET is not set');
  return value;
}

function sign(value: string): string {
  return createHmac('sha256', secret()).update(value).digest('base64url');
}

export function createSession(): string {
  const payload = `${Math.floor(Date.now() / 1000) + SESSION_SECONDS}.${randomBytes(16).toString('base64url')}`;
  return `${payload}.${sign(payload)}`;
}

export function validSession(value: string | undefined): boolean {
  if (!value) return false;
  const split = value.lastIndexOf('.');
  if (split < 1) return false;
  const payload = value.slice(0, split);
  const signature = value.slice(split + 1);
  const parts = payload.split('.');
  if (parts.length !== 2) return false;
  const expires = Number(parts[0]);
  if (!Number.isSafeInteger(expires) || expires <= Math.floor(Date.now() / 1000)) return false;
  const expected = sign(payload);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  return (
    actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer)
  );
}

export function createCsrf(): string {
  return randomBytes(32).toString('base64url');
}

export function setSession(c: Context): string {
  const session = createSession();
  setCookie(c, SESSION_COOKIE, session, {
    httpOnly: true,
    secure: c.req.url.startsWith('https://'),
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_SECONDS,
  });
  deleteCookie(c, CSRF_COOKIE, { path: '/' });
  return session;
}

export function clearSession(c: Context): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  deleteCookie(c, CSRF_COOKIE, { path: '/' });
}

export function setCsrf(c: Context): string {
  const existing = getCookie(c, CSRF_COOKIE);
  if (existing && /^[A-Za-z0-9_-]{43}$/.test(existing)) return existing;
  const token = createCsrf();
  setCookie(c, CSRF_COOKIE, token, {
    httpOnly: true,
    secure: c.req.url.startsWith('https://'),
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_SECONDS,
  });
  return token;
}

export const requireAdmin: MiddlewareHandler = async (c, next) => {
  if (!validSession(getCookie(c, SESSION_COOKIE))) {
    return c.redirect('/admin/login');
  }
  await next();
};

export async function validCsrf(c: Context): Promise<boolean> {
  const cookie = getCookie(c, CSRF_COOKIE);
  let submitted = c.req.header('X-CSRF-Token');
  if (!submitted) {
    const form = await c.req.raw.clone().formData();
    const value = form.get('csrf');
    submitted = typeof value === 'string' ? value : undefined;
  }
  if (!cookie || !submitted) return false;
  const cookieBuffer = Buffer.from(cookie);
  const submittedBuffer = Buffer.from(submitted);
  return (
    cookieBuffer.length === submittedBuffer.length && timingSafeEqual(cookieBuffer, submittedBuffer)
  );
}

export function verifyAdminPassword(password: string): boolean {
  const encoded = process.env.ADMIN_PASSWORD_HASH;
  if (!encoded) return false;
  const [scheme, nText, rText, pText, saltHex, hashHex, ...rest] = encoded.split('$');
  if (scheme !== 'scrypt' || rest.length > 0) return false;
  const n = Number(nText);
  const r = Number(rText);
  const p = Number(pText);
  if (![n, r, p].every(Number.isSafeInteger) || n < 2) return false;
  const salt = Buffer.from(saltHex ?? '', 'hex');
  const expected = Buffer.from(hashHex ?? '', 'hex');
  if (!salt.length || expected.length !== 32) return false;
  const actual = scryptSync(password, salt, expected.length, { N: n, r, p });
  return timingSafeEqual(actual, expected);
}
