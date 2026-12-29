'use client';

import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { useCallback, useRef, useState } from 'react';

import { useToast } from '@/components/web/toast-provider';
import { Button } from '@/components/web/ui/button';
import { APP_NAME, AUTH_ERROR_MESSAGES, ROUTE_PATHS, type UiUserRole } from '@/lib/constants/ui.constants';
import { cn } from '@/lib/utils';

export interface AppHeaderProps {
  displayName: string;
  role: UiUserRole;
}

const NAV_LINK_BASE_CLASS =
  'inline-flex items-center rounded-md px-3 py-1.5 text-sm font-medium transition-colors ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1';

export function AppHeader({ displayName, role }: AppHeaderProps) {
  const pathname = usePathname();
  const { error: showErrorToast } = useToast();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const logoutInFlightRef = useRef(false);

  const isTasksActive = pathname === ROUTE_PATHS.TASKS || pathname.startsWith(`${ROUTE_PATHS.TASKS}/`);
  const isDashboardActive = pathname === ROUTE_PATHS.DASHBOARD || pathname.startsWith(`${ROUTE_PATHS.DASHBOARD}/`);

  const handleLogout = useCallback(async () => {
    if (logoutInFlightRef.current) {
      return;
    }

    logoutInFlightRef.current = true;
    setIsLoggingOut(true);

    try {
      await signOut({ redirectTo: ROUTE_PATHS.LOGIN });
    } catch {
      logoutInFlightRef.current = false;
      setIsLoggingOut(false);
      showErrorToast(AUTH_ERROR_MESSAGES.LOGOUT_FAILED);
    }
  }, [showErrorToast]);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
      <div
        className={cn(
          'mx-auto flex min-h-14 w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6',
        )}
      >
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <Link
            href={ROUTE_PATHS.TASKS}
            className={cn(
              'whitespace-nowrap rounded-md text-base font-bold tracking-tight text-blue-700',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2',
            )}
          >
            {APP_NAME}
          </Link>
          <nav aria-label="주요 메뉴" className="flex items-center gap-1">
            <Link
              href={ROUTE_PATHS.TASKS}
              aria-current={isTasksActive ? 'page' : undefined}
              className={cn(
                NAV_LINK_BASE_CLASS,
                isTasksActive ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              )}
            >
              업무 목록
            </Link>
            {role === 'ADMIN' && (
              <Link
                href={ROUTE_PATHS.DASHBOARD}
                aria-current={isDashboardActive ? 'page' : undefined}
                className={cn(
                  NAV_LINK_BASE_CLASS,
                  isDashboardActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                )}
              >
                대시보드
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <span className="max-w-40 truncate text-sm font-medium text-slate-700" title={displayName}>
            {displayName}
          </span>
          <Button variant="outline" size="sm" onClick={handleLogout} disabled={isLoggingOut}>
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isLoggingOut ? '로그아웃 중...' : '로그아웃'}</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
