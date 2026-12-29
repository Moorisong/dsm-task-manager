import 'server-only';

import { NextRequest } from 'next/server';

import { auth, handlers } from '@/auth';
import { getEnv } from '@/server/config/env';
import { prisma } from '@/server/db/prisma';

const CURRENT_USER_SELECT = {
  id: true,
  displayName: true,
  role: true,
} as const;

export interface CurrentUser {
  id: string;
  displayName: string;
  role: 'ADMIN' | 'USER';
}

function extractSessionUserId(session: unknown): string | null {
  if (typeof session !== 'object' || session === null || !('user' in session)) {
    return null;
  }

  const user = session.user;
  if (typeof user !== 'object' || user === null || !('id' in user)) {
    return null;
  }

  return typeof user.id === 'string' && user.id.length > 0 ? user.id : null;
}

async function resolveSession(request?: Request): Promise<unknown> {
  try {
    return await auth();
  } catch (err: unknown) {
    if (!request) {
      throw err;
    }

    const sessionUrl = new URL('/api/auth/session', getEnv().AUTH_URL);
    const sessionRequest = new NextRequest(sessionUrl, {
      headers: {
        cookie: request.headers.get('cookie') ?? '',
      },
    });
    const response = await handlers.GET(sessionRequest);

    if (!response.ok) {
      return null;
    }

    return response.json();
  }
}

export async function getCurrentUser(request?: Request): Promise<CurrentUser | null> {
  const session = await resolveSession(request);
  const userId = extractSessionUserId(session);

  if (!userId) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: CURRENT_USER_SELECT,
  });

  if (!user) {
    return null;
  }

  return {
    id: user.id,
    displayName: user.displayName,
    role: user.role,
  };
}
