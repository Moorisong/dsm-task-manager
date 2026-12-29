'use client';

import { AlertTriangle, Clock, RefreshCw } from 'lucide-react';

import { StatusBadge } from '@/components/web/status-badge';
import { Button } from '@/components/web/ui/button';
import { STATUS_ACTION_LABEL, type UiTaskActionStatus, type UiUserRole } from '@/lib/constants/ui.constants';
import { getNextStatus } from '@/shared/task/task-status';
import type { TaskDetail } from '@/shared/task/task.types';
import { formatElapsed, formatKstDateTime } from '@/shared/time/format';

const LOADING_MESSAGE = '업무 정보를 불러오는 중입니다...';
const STALE_WARNING_MESSAGE = '최신 정보 확인에 실패했습니다. 최신 정보를 다시 조회한 뒤 변경할 수 있습니다.';
const RETRY_LABEL = '다시 시도';
const REFRESH_LABEL = '최신 내용 다시 조회';
const UPDATING_LABEL = '처리 중...';

export interface TaskDetailPanelProps {
  taskId: string;
  panelId: string;
  detail: TaskDetail | null;
  isLoading: boolean;
  loadError: string | null;
  isStale: boolean;
  needsRefresh: boolean;
  isUpdating: boolean;
  actionError: string | null;
  currentUser: { id: string; role: UiUserRole };
  onReload: () => void;
  onStatusChange: () => void;
}

function toActionStatus(status: TaskDetail['status']): UiTaskActionStatus | null {
  const next = getNextStatus(status);
  return next === 'IN_PROGRESS' || next === 'COMPLETED' ? next : null;
}

export function TaskDetailPanel({
  panelId,
  detail,
  isLoading,
  loadError,
  isStale,
  needsRefresh,
  isUpdating,
  actionError,
  currentUser,
  onReload,
  onStatusChange,
}: TaskDetailPanelProps) {
  const nextStatus = detail ? toActionStatus(detail.status) : null;
  const canChange = detail !== null && (currentUser.role === 'ADMIN' || detail.assigneeId === currentUser.id);
  const actionLabel = nextStatus ? STATUS_ACTION_LABEL.get(nextStatus) : undefined;
  const showActionButton = canChange && nextStatus !== null && actionLabel !== undefined;
  const showStaleBanner = detail !== null && (loadError !== null || isStale);

  return (
    <div
      id={panelId}
      role="region"
      aria-label={`${detail?.title ?? '업무'} 상세 정보`}
      className="space-y-4 border-t border-slate-200 bg-slate-50/70 px-4 py-4 sm:px-5"
    >
      {isLoading && !detail && (
        <p className="py-2 text-sm text-slate-600" role="status" aria-live="polite">
          {LOADING_MESSAGE}
        </p>
      )}

      {!isLoading && loadError && !detail && (
        <div className="space-y-3 rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-800" role="alert">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="min-w-0 flex-1 break-words">{loadError}</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onReload}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {RETRY_LABEL}
          </Button>
        </div>
      )}

      {detail && (
        <div className="space-y-4">
          {showStaleBanner && (
            <div
              className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
              role="alert"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="break-words font-medium">{STALE_WARNING_MESSAGE}</p>
                  {loadError && <p className="break-words text-xs text-amber-800">{loadError}</p>}
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" disabled={isLoading || isUpdating} onClick={onReload}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {REFRESH_LABEL}
              </Button>
            </div>
          )}

          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
            <h3 className="min-w-0 break-words text-sm font-semibold text-slate-900 sm:text-base">{detail.title}</h3>
            <StatusBadge status={detail.status} />
          </div>

          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-xs font-medium text-slate-500">담당자</dt>
              <dd className="mt-0.5 break-words text-slate-900">{detail.assigneeName}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-slate-500">마감일</dt>
              <dd className="mt-0.5 tabular-nums text-slate-900">{detail.dueDate}</dd>
            </div>
          </dl>

          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">메모</p>
            <div className="rounded-md border border-slate-200 bg-white p-3">
              <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{detail.memo || '-'}</p>
            </div>
          </div>

          {(detail.status === 'IN_PROGRESS' || detail.status === 'COMPLETED') && (
            <div className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>시간 기록 (KST)</span>
              </div>
              <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-500">시작 시각</dt>
                  <dd className="mt-0.5 tabular-nums text-slate-900">
                    {detail.startedAt ? formatKstDateTime(detail.startedAt) : '-'}
                  </dd>
                </div>
                {detail.status === 'COMPLETED' && (
                  <>
                    <div>
                      <dt className="text-xs text-slate-500">완료 시각</dt>
                      <dd className="mt-0.5 tabular-nums text-slate-900">
                        {detail.completedAt ? formatKstDateTime(detail.completedAt) : '-'}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-xs text-slate-500">소요 시간</dt>
                      <dd className="mt-0.5 font-medium tabular-nums text-slate-900">
                        {detail.elapsedSeconds !== null ? formatElapsed(detail.elapsedSeconds) : '-'}
                      </dd>
                    </div>
                  </>
                )}
              </dl>
            </div>
          )}

          {actionError && (
            <div
              className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
              role="alert"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p className="min-w-0 flex-1 break-words">{actionError}</p>
              </div>
              {needsRefresh && (
                <Button type="button" variant="outline" size="sm" disabled={isLoading || isUpdating} onClick={onReload}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  {REFRESH_LABEL}
                </Button>
              )}
            </div>
          )}

          {showActionButton && (
            <div className="flex justify-end pt-1">
              <Button
                type="button"
                size="sm"
                disabled={isUpdating || isLoading || needsRefresh || isStale}
                onClick={onStatusChange}
              >
                {isUpdating ? UPDATING_LABEL : actionLabel}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
