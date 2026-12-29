import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { ROUTE_PATHS, SESSION_EXPIRED_QUERY_KEY, SESSION_EXPIRED_QUERY_VALUE } from '@/lib/constants/ui.constants';
import { getCurrentUser } from '@/server/users/current-user';

import { LoginForm } from './login-form';

export const metadata: Metadata = {
  title: '로그인',
};

export interface LoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function isSessionExpiredReason(value: string | string[] | undefined): boolean {
  if (Array.isArray(value)) {
    return value[0] === SESSION_EXPIRED_QUERY_VALUE;
  }

  return value === SESSION_EXPIRED_QUERY_VALUE;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const user = await getCurrentUser();

  if (user) {
    redirect(ROUTE_PATHS.TASKS);
  }

  const resolvedSearchParams = await searchParams;
  const initialSessionExpired = isSessionExpiredReason(resolvedSearchParams[SESSION_EXPIRED_QUERY_KEY]);

  return <LoginForm initialSessionExpired={initialSessionExpired} />;
}
