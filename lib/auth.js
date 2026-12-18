// 교사 열쇠, 서명한 쿠키, 요청 출처 확인, 시도 횟수 제한.
import { createHmac, createHash, timingSafeEqual, randomBytes } from 'node:crypto';
import { HttpError } from './http.js';

export const TEACHER_COOKIE = 'mmc_t';
export const GROUP_COOKIE = 'mmc_g';
const HOUR = 3600 * 1000;
export const TEACHER_TTL = 12 * HOUR;
export const GROUP_TTL = 12 * HOUR;

export function teacherKey(env) {
  const key = String(env.TEACHER_KEY ?? '');
  return key.length >= 12 ? key : null;
}

export function sessionSecret(env) {
  const secret = String(env.SESSION_SECRET ?? '');
  if (secret.length >= 16) return secret;
  const key = teacherKey(env);
  return key ? createHmac('sha256', 'mmc-session').update(key).digest('hex') : null;
}

// 교사 열쇠가 바뀌면 이전 교사 쿠키를 쓰지 못하게 열쇠의 지문을 쿠키에 넣는다.
export function keyPrint(key) {
  return createHash('sha256').update(`mmc-key:${key}`).digest('base64url').slice(0, 12);
}

export function sameSecret(a, b) {
  const ha = createHash('sha256').update(String(a)).digest();
  const hb = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

export function sign(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${mac}`;
}

export function verify(token, secret, now = Date.now()) {
  if (!token || !secret) return null;
  const [body, mac, rest] = String(token).split('.');
  if (!body || !mac || rest !== undefined) return null;
  const want = createHmac('sha256', secret).update(body).digest();
  const got = Buffer.from(mac, 'base64url');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  let data;
  try {
    data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || typeof data.exp !== 'number' || data.exp < now) return null;
  return data;
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const name = part.slice(0, i).trim();
    if (!(name in out)) out[name] = part.slice(i + 1).trim();
  }
  return out;
}

export function cookie(name, value, { maxAgeMs, secure }) {
  const parts = [`${name}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${Math.floor(maxAgeMs / 1000)}`];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function clearCookie(name, { secure }) {
  return cookie(name, '', { maxAgeMs: 0, secure });
}

export function isSecure(req, env) {
  return Boolean(env.VERCEL) || env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https';
}

export function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
  const real = String(req.headers['x-real-ip'] ?? '').trim();
  return (forwarded || real || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

// 상태를 바꾸는 요청은 같은 사이트에서 JSON으로 보낸 것만 받는다.
export function checkOrigin(req) {
  const type = String(req.headers['content-type'] ?? '');
  if (!type.toLowerCase().startsWith('application/json')) throw new HttpError(415, 'JSON 요청만 받아요.');
  const origin = req.headers.origin;
  if (origin) {
    let host = null;
    try {
      host = new URL(origin).host;
    } catch {
      host = null;
    }
    const allowed = [req.headers.host, req.headers['x-forwarded-host']].filter(Boolean);
    if (!host || !allowed.includes(host)) throw new HttpError(403, '다른 사이트에서 보낸 요청은 받지 않아요.');
    return;
  }
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, '다른 사이트에서 보낸 요청은 받지 않아요.');
}

export async function limit(store, key, max, ttlSec) {
  const n = await store.hit(key, ttlSec);
  if (n > max) throw new HttpError(429, '시도가 너무 많아요. 잠시 뒤에 다시 해 주세요.');
}

// 헷갈리기 쉬운 글자(0, O, 1, I)는 뺐다. 32글자라 한 바이트를 고르게 나눌 수 있다.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomCode(length = 6, alphabet = CODE_ALPHABET) {
  const bytes = randomBytes(length);
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
}

export function randomId(length = 10) {
  return randomCode(length, 'abcdefghijkmnpqrstuvwxyz23456789');
}
