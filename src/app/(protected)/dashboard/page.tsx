import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { LOGIN_SESSION_EXPIRED_PATH, ROUTE_PATHS } from '@/lib/constants/ui.constants';
import { getCurrentUser } from '@/server/users/current-user';

import { DashboardView } from './dashboard-view';

export const metadata: Metadata = {
  title: '대시보드',
};

export default async function DashboardPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect(LOGIN_SESSION_EXPIRED_PATH);
  }

  if (user.role !== 'ADMIN') {
    redirect(ROUTE_PATHS.TASKS);
  }

  return <DashboardView />;
}
