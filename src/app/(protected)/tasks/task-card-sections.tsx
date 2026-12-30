'use client';

import { AlertTriangle, Clock, RefreshCw } from 'lucide-react';

import { Button } from '@/components/web/ui/button';
import type { TaskDetail } from '@/shared/task/task.types';
import { formatElapsed, formatKstDateTime } from '@/shared/time/format';

import type { TaskCardActionState } from './task-card-meta';

const STALE_WARNING_MESSAGE = '최신 정보 확인에 실패했습니다. 최신 정보를 다시 조회한 뒤 변경할 수 있습니다.';
const REFRESH_LABEL = '최신 내용 다시 조회';

export interface TaskTimeRecordSectionProps {
  status: TaskDetail['status'];
  startedAt: string | null;
  completedAt: string | null;
  elapsedSeconds: number | null;
}

export function TaskTimeRecordSection({ status, startedAt, completedAt, elapsedSeconds }: TaskTimeRecordSectionProps) {
  return (
    <div data-testid="task-time-record" className="flex min-w-0 items-start gap-1.5 text-xs leading-4 text-slate-500">
      <Clock className="mt-px h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
      <dl className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <div className="inline-flex items-baseline gap-1">
          <dt className="text-slate-500">시작</dt>
          <dd className="tabular-nums text-slate-600">{startedAt ? formatKstDateTime(startedAt) : '-'}</dd>
        </div>
        {status === 'COMPLETED' && (
          <>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <div className="inline-flex items-baseline gap-1">
              <dt className="text-slate-500">완료</dt>
              <dd className="tabular-nums text-slate-600">{completedAt ? formatKstDateTime(completedAt) : '-'}</dd>
            </div>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <div className="inline-flex items-baseline gap-1">
              <dt className="text-slate-500">소요</dt>
              <dd className="font-medium tabular-nums text-slate-700">
                {elapsedSeconds !== null ? formatElapsed(elapsedSeconds) : '-'}
              </dd>
            </div>
          </>
        )}
      </dl>
    </div>
  );
}

export interface TaskCardAlertsSectionProps {
  taskId: string;
  actionState: TaskCardActionState;
  onReloadTask: (taskId: string) => void;
}

export function TaskCardAlertsSection({ taskId, actionState, onReloadTask }: TaskCardAlertsSectionProps) {
  const showStaleBanner = actionState.loadError !== null;
  const showActionError = actionState.actionError !== null;
  const showRefreshButton = actionState.needsRefresh || actionState.isStale;
  const isReloadDisabled = actionState.isReloading || actionState.isUpdating;

  return (
    <>
      {showStaleBanner && (
        <div
          className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"
          role="alert"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="break-words font-medium">{STALE_WARNING_MESSAGE}</p>
              <p className="break-words text-amber-800">{actionState.loadError}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isReloadDisabled}
            onClick={() => onReloadTask(taskId)}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {REFRESH_LABEL}
          </Button>
        </div>
      )}

      {showActionError && (
        <div
          className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
          role="alert"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <p className="min-w-0 flex-1 break-words">{actionState.actionError}</p>
          </div>
          {showRefreshButton && !showStaleBanner && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isReloadDisabled}
              onClick={() => onReloadTask(taskId)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {REFRESH_LABEL}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
