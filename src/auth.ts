import 'server-only';

import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';

import { SESSION_MAX_AGE_SECONDS } from '@/server/auth/auth.constants';
import { authorizeCredentials } from '@/server/auth/credentials';
import { isLoginExpired } from '@/server/auth/session-policy';
import { clock } from '@/server/tasks/clock';

const useSecureCookies = process.env.AUTH_URL?.startsWith('https://') ?? false;
const cookiePrefix = useSecureCookies ? '__Secure-' : '';
const csrfCookiePrefix = useSecureCookies ? '__Host-' : '';

function isUserRole(value: unknown): value is 'ADMIN' | 'USER' {
  return value === 'ADMIN' || value === 'USER';
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  useSecureCookies,
  session: {
    strategy: 'jwt',
    maxAge: SESSION_MAX_AGE_SECONDS,
    updateAge: SESSION_MAX_AGE_SECONDS,
  },
  pages: {
    signIn: '/login',
  },
  cookies: {
    sessionToken: {
      name: `${cookiePrefix}authjs.session-token`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: useSecureCookies,
      },
    },
    callbackUrl: {
      name: `${cookiePrefix}authjs.callback-url`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: useSecureCookies,
      },
    },
    csrfToken: {
      name: `${csrfCookiePrefix}authjs.csrf-token`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: useSecureCookies,
      },
    },
  },
  providers: [
    Credentials({
      credentials: {
        username: {},
        password: {},
      },
      authorize: (creds, req) =>
        authorizeCredentials(
          {
            username: creds.username,
            password: creds.password,
          },
          req.headers,
        ),
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      const nowSec = Math.floor(clock.now().getTime() / 1000);

      if (user) {
        token.sub = user.id;
        token.role = isUserRole(user.role) ? user.role : undefined;
        token.loginAt = nowSec;
        return token;
      }

      if (typeof token.loginAt !== 'number' || isLoginExpired(token.loginAt, nowSec)) {
        return null;
      }

      return token;
    },
    session({ session, token }) {
      if (typeof token.sub === 'string') {
        session.user.id = token.sub;
      }

      if (isUserRole(token.role)) {
        session.user.role = token.role;
      }

      return session;
    },
  },
});
