'use client';

import { AlertCircle, RefreshCw } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/web/ui/button';
import { Card, CardContent } from '@/components/web/ui/card';
import { LOGIN_SESSION_EXPIRED_PATH, TASK_MESSAGES } from '@/lib/constants/ui.constants';
import { cn } from '@/lib/utils';

import { DashboardSummary } from './dashboard-summary';
import { useDashboardData } from './use-dashboard-data';
import { WorkloadChart } from './workload-chart';
import { WorkloadTable } from './workload-table';

const RELOGIN_LINK_CLASS =
  'inline-flex h-8 items-center justify-center rounded-md bg-blue-600 px-3 text-xs font-medium ' +
  'text-white transition-colors hover:bg-blue-700 focus-visible:outline-none ' +
  'focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1';

function DashboardLoadingSkeleton() {
  return (
    <div role="status" aria-label="대시보드 불러오는 중" className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Card key={index} className="p-4">
            <div className="h-4 w-16 animate-pulse rounded bg-slate-200" />
            <div className="mt-3 h-7 w-12 animate-pulse rounded bg-slate-200" />
          </Card>
        ))}
      </div>
      <Card className="p-6">
        <div className="h-5 w-40 animate-pulse rounded bg-slate-200" />
        <div className="mt-4 space-y-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-6 w-full animate-pulse rounded bg-slate-100" />
          ))}
        </div>
      </Card>
    </div>
  );
}

export function DashboardView() {
  const { data, isLoading, error, isUnauthenticated, fetchDashboard } = useDashboardData();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">대시보드</h1>
          <p className="text-sm text-slate-600">{TASK_MESSAGES.DASHBOARD_BASIS_NOTICE}</p>
        </div>

        <Button type="button" variant="outline" size="sm" onClick={() => void fetchDashboard()} disabled={isLoading}>
          <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} aria-hidden="true" />
          <span>새로고침</span>
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className={cn(
            'flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm',
            isUnauthenticated ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-red-200 bg-red-50 text-red-900',
          )}
        >
          <div className="flex items-center gap-2">
            <AlertCircle
              className={cn('h-4 w-4 shrink-0', isUnauthenticated ? 'text-amber-700' : 'text-red-700')}
              aria-hidden="true"
            />
            <p className="leading-snug">{error}</p>
          </div>
          {isUnauthenticated ? (
            <Link href={LOGIN_SESSION_EXPIRED_PATH} className={RELOGIN_LINK_CLASS}>
              다시 로그인
            </Link>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void fetchDashboard()}
              disabled={isLoading}
            >
              다시 시도
            </Button>
          )}
        </div>
      )}

      {isLoading && !data && <DashboardLoadingSkeleton />}

      {!isLoading && !data && !error && (
        <Card>
          <CardContent className="py-10 text-center text-sm text-slate-500">
            표시할 대시보드 데이터가 없습니다.
          </CardContent>
        </Card>
      )}

      {data && (
        <div className="space-y-6">
          <DashboardSummary totals={data.totals} />
          <WorkloadChart totals={data.totals} />
          <WorkloadTable assignees={data.assignees} />
        </div>
      )}
    </div>
  );
}
