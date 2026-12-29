import './setup-env';

import { config } from 'dotenv';
import { NextRequest } from 'next/server';

import { GET as authGet, POST as authPost } from '@/app/api/auth/[...nextauth]/route';

import { assertTestDatabase } from './db';

const DEFAULT_AUTH_URL = 'http://127.0.0.1:3100';
const JSON_CONTENT_TYPE = 'application/json';
const FORM_CONTENT_TYPE = 'application/x-www-form-urlencoded';
const IP_STATE_KEY = '__dsmTestIpCounter';

const globalForIp = globalThis as unknown as {
  [IP_STATE_KEY]?: number;
};

export function loadTestEnv(): void {
  config({ path: '.env.test', override: true });
  assertTestDatabase();
}

export function getTestAuthUrl(): string {
  return process.env.AUTH_URL ?? DEFAULT_AUTH_URL;
}

export function getTestAuthOrigin(): string {
  return new URL(getTestAuthUrl()).origin;
}

export function nextTestIp(): string {
  const next = (globalForIp[IP_STATE_KEY] ?? 0) + 1;
  globalForIp[IP_STATE_KEY] = next;

  const octet2 = Math.floor(next / 65025) % 255;
  const octet3 = Math.floor(next / 255) % 255;
  const octet4 = (next % 254) + 1;
  return `10.${octet2}.${octet3}.${octet4}`;
}

function getSetCookieHeaders(headers: Headers): string[] {
  if (typeof headers.getSetCookie === 'function') {
    const cookies = headers.getSetCookie();
    if (cookies.length > 0) {
      return cookies;
    }
  }

  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

function parseCookiePair(setCookie: string): { name: string; value: string; expired: boolean } | null {
  const segments = setCookie.split(';').map((part) => part.trim());
  const first = segments[0];
  if (!first) {
    return null;
  }

  const eqIndex = first.indexOf('=');
  if (eqIndex <= 0) {
    return null;
  }

  const name = first.slice(0, eqIndex).trim();
  const value = first.slice(eqIndex + 1);
  const expired =
    value.length === 0 ||
    segments.slice(1).some((attr) => /^max-age=0$/i.test(attr) || /^expires=.*1970/i.test(attr));

  return { name, value, expired };
}

function parseCookieHeader(cookieHeader: string): Map<string, string> {
  const jar = new Map<string, string>();
  if (!cookieHeader.trim()) {
    return jar;
  }

  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const name = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1);
    if (value.length > 0) {
      jar.set(name, value);
    }
  }

  return jar;
}

export function mergeCookieHeader(existingCookie: string, setCookies: readonly string[]): string {
  const jar = parseCookieHeader(existingCookie);

  for (const raw of setCookies) {
    const parsed = parseCookiePair(raw);
    if (!parsed) {
      continue;
    }
    if (parsed.expired) {
      jar.delete(parsed.name);
    } else {
      jar.set(parsed.name, parsed.value);
    }
  }

  return Array.from(jar.entries(), ([name, value]) => `${name}=${value}`).join('; ');
}

export function hasSessionCookie(cookieHeader: string): boolean {
  const jar = parseCookieHeader(cookieHeader);
  for (const name of jar.keys()) {
    if (name.includes('authjs.session-token')) {
      return true;
    }
  }
  return false;
}

async function fetchCsrf(existingCookie = ''): Promise<{ csrfToken: string; cookie: string }> {
  const authUrl = getTestAuthUrl();
  const csrfUrl = new URL('/api/auth/csrf', authUrl);
  const headers = new Headers({ Origin: getTestAuthOrigin() });
  if (existingCookie) {
    headers.set('Cookie', existingCookie);
  }

  const req = new NextRequest(csrfUrl, { method: 'GET', headers });
  const res = await authGet(req);
  if (!res.ok) {
    throw new Error(`CSRF 토큰 발급 실패: HTTP ${res.status}`);
  }

  const body: unknown = await res.json();
  if (
    typeof body !== 'object' ||
    body === null ||
    !('csrfToken' in body) ||
    typeof body.csrfToken !== 'string' ||
    body.csrfToken.length === 0
  ) {
    throw new Error('CSRF 응답 본문에 csrfToken이 없습니다.');
  }

  const mergedCookie = mergeCookieHeader(existingCookie, getSetCookieHeaders(res.headers));
  return { csrfToken: body.csrfToken, cookie: mergedCookie };
}

export interface RawCredentialsPostOptions {
  ip?: string;
  origin?: string | null;
  headers?: Record<string, string>;
}

export interface RawCredentialsPostResult {
  response: Response;
  cookie: string;
  setCookies: string[];
}

export async function rawCredentialsPost(
  username: string,
  password: string,
  options: RawCredentialsPostOptions = {},
): Promise<RawCredentialsPostResult> {
  const { csrfToken, cookie: csrfCookie } = await fetchCsrf();
  const authUrl = getTestAuthUrl();
  const callbackUrl = new URL('/api/auth/callback/credentials', authUrl);

  const formParams = new URLSearchParams({
    csrfToken,
    username,
    password,
  });

  const headers = new Headers({
    'Content-Type': FORM_CONTENT_TYPE,
    Cookie: csrfCookie,
    'x-real-ip': options.ip ?? nextTestIp(),
  });

  if (options.origin === undefined) {
    headers.set('Origin', getTestAuthOrigin());
  } else if (options.origin !== null) {
    headers.set('Origin', options.origin);
  }

  if (options.headers) {
    for (const [key, value] of Object.entries(options.headers)) {
      headers.set(key, value);
    }
  }

  const req = new NextRequest(callbackUrl, {
    method: 'POST',
    headers,
    body: formParams.toString(),
  });

  const response = await authPost(req);
  const setCookies = getSetCookieHeaders(response.headers);
  const cookie = mergeCookieHeader(csrfCookie, setCookies);

  return { response, cookie, setCookies };
}

export async function createAuthCookie(username: string, password: string, ip?: string): Promise<string> {
  const { response, cookie } = await rawCredentialsPost(username, password, { ip });
  if (!hasSessionCookie(cookie)) {
    const location = response.headers.get('Location') ?? '';
    throw new Error(`테스트 로그인 실패(${username}): status=${response.status}, location=${location}`);
  }
  return cookie;
}

export async function signOutWithCookie(sessionCookie: string): Promise<{ response: Response; cookie: string }> {
  const { csrfToken, cookie: csrfCookie } = await fetchCsrf(sessionCookie);
  const signOutUrl = new URL('/api/auth/signout', getTestAuthUrl());
  const formParams = new URLSearchParams({ csrfToken });

  const req = new NextRequest(signOutUrl, {
    method: 'POST',
    headers: {
      'Content-Type': FORM_CONTENT_TYPE,
      Origin: getTestAuthOrigin(),
      Cookie: csrfCookie,
    },
    body: formParams.toString(),
  });

  const response = await authPost(req);
  const cookie = mergeCookieHeader(csrfCookie, getSetCookieHeaders(response.headers));
  return { response, cookie };
}

export interface BuildRequestOptions {
  method?: string;
  body?: unknown;
  cookie?: string;
  origin?: string | null;
  headers?: Record<string, string>;
}

export function buildRequest(urlPath: string, options: BuildRequestOptions = {}): NextRequest {
  const method = options.method ?? 'GET';
  const url = new URL(urlPath, getTestAuthUrl());
  const headers = new Headers();

  if (options.origin === undefined) {
    headers.set('Origin', getTestAuthOrigin());
  } else if (options.origin !== null) {
    headers.set('Origin', options.origin);
  }

  if (options.cookie) {
    headers.set('Cookie', options.cookie);
  }

  let body: string | undefined;
  if (options.body !== undefined) {
    headers.set('Content-Type', JSON_CONTENT_TYPE);
    body = JSON.stringify(options.body);
  }

  if (options.headers) {
    for (const [key, value] of Object.entries(options.headers)) {
      headers.set(key, value);
    }
  }

  return new NextRequest(url, {
    method,
    headers,
    ...(body !== undefined ? { body } : {}),
  });
}

export function createRouteContext(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

export function resetLoginRateLimiter(): void {
  // 프로덕션 모듈(loginRateLimiter)은 reset 함수를 노출하지 않으므로
  // 각 테스트에서 고유 username 및 nextTestIp()로 버킷을 격리한다.
}
