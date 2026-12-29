import 'server-only';

import { CredentialsSignin } from 'next-auth';

import { prisma } from '@/server/db/prisma';
import { loginSchema } from '@/shared/auth/login.schema';

import { RATE_LIMITED_CODE } from './auth.constants';
import { getClientIp } from './client-ip';
import { loginRateLimiter } from './login-rate-limiter';
import { getDummyHash, verifyPassword } from './password';

export class RateLimitedSignin extends CredentialsSignin {
  code = RATE_LIMITED_CODE;
}

export interface AuthorizedUser {
  id: string;
  name: string;
  role: 'ADMIN' | 'USER';
}

export async function authorizeCredentials(rawCredentials: unknown, headers: Headers): Promise<AuthorizedUser | null> {
  const parsed = loginSchema.safeParse(rawCredentials);
  if (!parsed.success) {
    return null;
  }

  const { username, password } = parsed.data;
  const ip = getClientIp(headers);
  const reservation = loginRateLimiter.reserveAttempt(username, ip);

  if (!reservation) {
    throw new RateLimitedSignin();
  }

  try {
    const user = await prisma.user.findUnique({
      where: { username },
      select: {
        id: true,
        username: true,
        displayName: true,
        passwordHash: true,
        role: true,
      },
    });

    if (!user) {
      await verifyPassword(password, await getDummyHash());
      reservation.fail();
      return null;
    }

    const isPasswordValid = await verifyPassword(password, user.passwordHash);
    if (!isPasswordValid) {
      reservation.fail();
      return null;
    }

    reservation.succeed();
    return {
      id: user.id,
      name: user.displayName,
      role: user.role,
    };
  } finally {
    reservation.release();
  }
}
