import { NextResponse, type NextRequest } from 'next/server';

import { handlers } from '@/auth';
import { LOGIN_CALLBACK_PATH, RATE_LIMITED_CODE, RATE_LIMITED_MESSAGE } from '@/server/auth/auth.constants';
import { getClientIp } from '@/server/auth/client-ip';
import { loginRateLimiter } from '@/server/auth/login-rate-limiter';
import { NO_STORE_CACHE_CONTROL } from '@/server/http/respond';
import { ERROR_CODE } from '@/shared/api/error-codes';

function createRateLimitedResponse(request: NextRequest): NextResponse {
  const wantsAuthRedirectJson = request.headers.get('x-auth-return-redirect') === '1';
  const origin = new URL(request.url).origin;
  const fallbackUrl = `${origin}/login?error=CredentialsSignin&code=${RATE_LIMITED_CODE}`;

  return NextResponse.json(
    {
      code: ERROR_CODE.RATE_LIMITED,
      message: RATE_LIMITED_MESSAGE,
      ...(wantsAuthRedirectJson ? { url: fallbackUrl } : {}),
    },
    {
      status: 429,
      headers: {
        'Cache-Control': NO_STORE_CACHE_CONTROL,
      },
    },
  );
}

function hasRateLimitedCode(urlValue: string): boolean {
  try {
    const parsedUrl = new URL(urlValue, 'http://localhost');
    return parsedUrl.searchParams.get('code') === RATE_LIMITED_CODE;
  } catch {
    return false;
  }
}

async function isRateLimitedAuthResponse(response: Response): Promise<boolean> {
  const location = response.headers.get('Location');
  if (location && hasRateLimitedCode(location)) {
    return true;
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    return false;
  }

  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);

  if (typeof body === 'object' && body !== null && 'url' in body && typeof body.url === 'string') {
    return hasRateLimitedCode(body.url);
  }

  return false;
}

async function extractUsername(request: NextRequest): Promise<string | null> {
  try {
    const formData = await request.clone().formData();
    const rawUsername = formData.get('username');
    return typeof rawUsername === 'string' ? rawUsername : null;
  } catch {
    return null;
  }
}

export const GET = handlers.GET;

export async function POST(request: NextRequest): Promise<Response> {
  const pathname = new URL(request.url).pathname;

  if (pathname.endsWith(LOGIN_CALLBACK_PATH)) {
    const username = await extractUsername(request);
    if (username !== null) {
      const ip = getClientIp(request.headers);
      if (loginRateLimiter.isBlocked(username, ip)) {
        return createRateLimitedResponse(request);
      }
    }

    const response = await handlers.POST(request);
    if (await isRateLimitedAuthResponse(response)) {
      return createRateLimitedResponse(request);
    }

    return response;
  }

  return handlers.POST(request);
}
