'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useToast } from '@/components/web/toast-provider';
import { isCanceledError, parseApiError } from '@/lib/api/api-error';
import { apiClient } from '@/lib/api/axios-client';
import { AUTH_ERROR_MESSAGES, READ_TIMEOUT_MS, ROUTE_PATHS } from '@/lib/constants/ui.constants';
import type { DashboardResponse } from '@/shared/dashboard/dashboard.types';

import { isDashboardResponse } from './dashboard-guard';

const DASHBOARD_API_PATH = '/api/dashboard';
const INVALID_DASHBOARD_RESPONSE_MESSAGE = '대시보드 응답 형식이 올바르지 않습니다.';
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;

export interface UseDashboardDataResult {
  data: DashboardResponse | null;
  isLoading: boolean;
  error: string | null;
  isUnauthenticated: boolean;
  fetchDashboard: () => Promise<void>;
}

export function useDashboardData(): UseDashboardDataResult {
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
        throw new Error(INVALID_DASHBOARD_RESPONSE_MESSAGE);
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

  return {
    data,
    isLoading,
    error,
    isUnauthenticated,
    fetchDashboard,
  };
}

