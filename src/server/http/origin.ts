import 'server-only';

import { getEnv } from '@/server/config/env';
import { ERROR_CODE } from '@/shared/api/error-codes';

import { AppError } from './app-error';

const FORBIDDEN_ORIGIN_MESSAGE = '허용되지 않은 요청 출처입니다.';
const DEVELOPMENT_ENV = 'development';
const DEV_LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1']);

function parseOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    return url.origin === 'null' ? null : url.origin;
  } catch {
    return null;
  }
}

export function getAllowedOrigins(authUrl: string, nodeEnv: string | undefined): Set<string> {
  const expectedUrl = new URL(authUrl);
  const allowed = new Set<string>([expectedUrl.origin]);

  if (
    nodeEnv === DEVELOPMENT_ENV &&
    expectedUrl.protocol === 'http:' &&
    DEV_LOOPBACK_HOSTS.has(expectedUrl.hostname)
  ) {
    const portPart = expectedUrl.port ? `:${expectedUrl.port}` : '';
    for (const host of DEV_LOOPBACK_HOSTS) {
      allowed.add(`http://${host}${portPart}`);
    }
  }

  return allowed;
}

export function assertSameOrigin(request: Request): void {
  const originHeader = request.headers.get('origin');
  if (!originHeader) {
    throw new AppError(ERROR_CODE.FORBIDDEN, FORBIDDEN_ORIGIN_MESSAGE);
  }

  const requestOrigin = parseOrigin(originHeader);
  const allowedOrigins = getAllowedOrigins(getEnv().AUTH_URL, process.env.NODE_ENV);

  if (requestOrigin === null || !allowedOrigins.has(requestOrigin)) {
    throw new AppError(ERROR_CODE.FORBIDDEN, FORBIDDEN_ORIGIN_MESSAGE);
  }
}
