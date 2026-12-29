'use client';

import { AlertCircle, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useToast } from '@/components/web/toast-provider';
import { Button } from '@/components/web/ui/button';
import { Card, CardContent } from '@/components/web/ui/card';
import { isCanceledError, parseApiError } from '@/lib/api/api-error';
import { apiClient } from '@/lib/api/axios-client';
import {
  AUTH_ERROR_MESSAGES,
  LOGIN_SESSION_EXPIRED_PATH,
  READ_TIMEOUT_MS,
  ROUTE_PATHS,
  TASK_MESSAGES,
} from '@/lib/constants/ui.constants';
import { cn } from '@/lib/utils';
import type { DashboardResponse } from '@/shared/dashboard/dashboard.types';

import { DashboardSummary } from './dashboard-summary';
import { WorkloadChart } from './workload-chart';
import { WorkloadTable } from './workload-table';

const DASHBOARD_API_PATH = '/api/dashboard';
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDashboardTotals(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.total === 'number' &&
    typeof value.pending === 'number' &&
    typeof value.inProgress === 'number' &&
    typeof value.completed === 'number' &&
    typeof value.remaining === 'number'
  );
}

function isDashboardResponse(value: unknown): value is DashboardResponse {
  if (!isRecord(value) || !isDashboardTotals(value.totals) || !Array.isArray(value.assignees)) {
    return false;
  }

  return value.assignees.every((item) => {
    if (!isRecord(item)) {
      return false;
    }

    return typeof item.assigneeId === 'string' && typeof item.assigneeName === 'string' && isDashboardTotals(item);
  });
}

function DashboardLoadingSkeleton() {
  return (
    <div role="status" aria-label="대시보드 불러오는 중" className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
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
  const router = useRouter();
  const { error: showErrorToast } = useToast();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isUnauthenticated, setIsUnauthenticated] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  const fetchDashboard = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsLoading(true);
    setError(null);
    setIsUnauthenticated(false);

    try {
      const response = await apiClient.get<unknown>(DASHBOARD_API_PATH, {
        timeout: READ_TIMEOUT_MS,
        signal: controller.signal,
      });

      if (controller.signal.aborted) {
        return;
      }

      if (!isDashboardResponse(response.data)) {
        throw new Error('대시보드 응답 형식이 올바르지 않습니다.');
      }

      setData(response.data);
    } catch (err: unknown) {
      if (isCanceledError(err) || controller.signal.aborted) {
        return;
      }

      const normalized = parseApiError(err);

      if (normalized.status === HTTP_FORBIDDEN) {
        showErrorToast(AUTH_ERROR_MESSAGES.FORBIDDEN);
        router.replace(ROUTE_PATHS.TASKS);
        return;
      }

      if (normalized.status === HTTP_UNAUTHORIZED) {
        setIsUnauthenticated(true);
        setError(AUTH_ERROR_MESSAGES.SESSION_EXPIRED);
        return;
      }

      setError(normalized.message);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsLoading(false);
      }
    }
  }, [router, showErrorToast]);

  useEffect(() => {
    void fetchDashboard();

    return () => {
      abortControllerRef.current?.abort();
    };
  }, [fetchDashboard]);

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
            isUnauthenticated
              ? 'border-amber-200 bg-amber-50 text-amber-950'
              : 'border-red-200 bg-red-50 text-red-900',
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
            <Link
              href={LOGIN_SESSION_EXPIRED_PATH}
              className={
                'inline-flex h-8 items-center justify-center rounded-md bg-blue-600 px-3 text-xs font-medium ' +
                'text-white transition-colors hover:bg-blue-700 focus-visible:outline-none ' +
                'focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1'
              }
            >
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
          <WorkloadChart assignees={data.assignees} />
          <WorkloadTable assignees={data.assignees} />
        </div>
      )}
    </div>
  );
}
