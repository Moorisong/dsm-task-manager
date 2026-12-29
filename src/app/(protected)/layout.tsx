import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { AppHeader } from '@/components/web/app-header';
import { SessionExpiredBanner } from '@/components/web/session-expired-banner';
import { LOGIN_SESSION_EXPIRED_PATH } from '@/lib/constants/ui.constants';
import { getCurrentUser } from '@/server/users/current-user';

export default async function ProtectedLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();

  if (!user) {
    redirect(LOGIN_SESSION_EXPIRED_PATH);
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <SessionExpiredBanner />
      <AppHeader displayName={user.displayName} role={user.role} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      <footer className="border-t border-slate-200 py-4 text-center text-xs text-slate-400">DSM Task Manager</footer>
    </div>
  );
}
