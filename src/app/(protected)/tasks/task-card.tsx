'use client';

import { AlertTriangle, Calendar, Clock, RefreshCw, User } from 'lucide-react';

import { StatusBadge } from '@/components/web/status-badge';
import { Button } from '@/components/web/ui/button';
import { STATUS_ACTION_LABEL, type UiTaskActionStatus, type UiUserRole } from '@/lib/constants/ui.constants';
import { cn } from '@/lib/utils';
import { getNextStatus } from '@/shared/task/task-status';
import type { TaskDetail } from '@/shared/task/task.types';
import { getTodayKstDateOnly, isPastDueDate } from '@/shared/time/date-only';
import { formatElapsed, formatKstDateTime } from '@/shared/time/format';

import type { TaskCardActionState } from './use-task-card-actions';

const STALE_WARNING_MESSAGE = '최신 정보 확인에 실패했습니다. 최신 정보를 다시 조회한 뒤 변경할 수 있습니다.';
const EMPTY_MEMO_MESSAGE = '등록된 메모가 없습니다.';
const REFRESH_LABEL = '최신 내용 다시 조회';
const UPDATING_LABEL = '처리 중...';
const EDIT_LABEL = '수정';
const DELETE_LABEL = '삭제';

export interface TaskCardProps {
  task: TaskDetail;
  currentUser: { id: string; role: UiUserRole };
  actionState: TaskCardActionState;
  onStatusChange: (task: TaskDetail) => void;
  onReloadTask: (taskId: string) => void;
  onEditTask: (task: TaskDetail) => void;
  onDeleteTask: (task: TaskDetail) => void;
}

function toActionStatus(status: TaskDetail['status']): UiTaskActionStatus | null {
  const next = getNextStatus(status);
  return next === 'IN_PROGRESS' || next === 'COMPLETED' ? next : null;
}

interface DueDateMeta {
  textClass: string;
  iconClass: string;
  label: string | null;
}

const DEFAULT_DUE_DATE_META: DueDateMeta = {
  textClass: 'text-slate-700',
  iconClass: 'text-slate-400',
  label: null,
};

function getDueDateMeta(dueDate: string, status: TaskDetail['status']): DueDateMeta {
  if (status === 'COMPLETED') {
    return DEFAULT_DUE_DATE_META;
  }
  const todayKst = getTodayKstDateOnly();
  if (isPastDueDate(dueDate, todayKst)) {
    return { textClass: 'font-medium text-red-600', iconClass: 'text-red-500', label: '마감 초과' };
  }
  if (dueDate === todayKst) {
    return { textClass: 'font-medium text-orange-600', iconClass: 'text-orange-500', label: '오늘 마감' };
  }
  return DEFAULT_DUE_DATE_META;
}

export function TaskCard({
  task,
  currentUser,
  actionState,
  onStatusChange,
  onReloadTask,
  onEditTask,
  onDeleteTask,
}: TaskCardProps) {
  const isAdmin = currentUser.role === 'ADMIN';
  const nextStatus = toActionStatus(task.status);
  const canChangeStatus = isAdmin || task.assigneeId === currentUser.id;
  const actionLabel = nextStatus ? STATUS_ACTION_LABEL.get(nextStatus) : undefined;
  const showStatusButton = canChangeStatus && nextStatus !== null && actionLabel !== undefined;
  const showFooter = showStatusButton || isAdmin;
  const hasMemo = task.memo !== null && task.memo.trim().length > 0;
  const hasTimeRecord = task.status === 'IN_PROGRESS' || task.status === 'COMPLETED';
  const dueDateMeta = getDueDateMeta(task.dueDate, task.status);
  const showStaleBanner = actionState.loadError !== null;
  const showActionError = actionState.actionError !== null;
  const showRefreshButton = actionState.needsRefresh || actionState.isStale;
  const isActionDisabled =
    actionState.isUpdating || actionState.isReloading || actionState.needsRefresh || actionState.isStale;

  return (
    <article
      aria-label={task.title}
      className="flex h-full min-w-0 flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-xs"
    >
      <div className="min-w-0 space-y-3">
        <div className="flex items-start justify-between gap-2.5">
          <h2 className="min-w-0 flex-1 break-words text-base font-semibold leading-snug text-slate-900 [overflow-wrap:anywhere]">
            {task.title}
          </h2>
          <StatusBadge status={task.status} className="shrink-0" />
        </div>

        <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
          <div className="inline-flex min-w-0 items-center gap-1.5">
            <dt className="inline-flex items-center text-slate-400">
              <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="sr-only">담당자</span>
            </dt>
            <dd className="break-words font-medium text-slate-700 [overflow-wrap:anywhere]">{task.assigneeName}</dd>
          </div>
          <div className="inline-flex min-w-0 items-center gap-1.5">
            <dt className={cn('inline-flex items-center gap-1 whitespace-nowrap', dueDateMeta.iconClass)}>
              <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="text-slate-500">마감일</span>
            </dt>
            <dd className={cn('flex flex-wrap items-center gap-x-1 tabular-nums', dueDateMeta.textClass)}>
              <span className="whitespace-nowrap">{task.dueDate}</span>
              {dueDateMeta.label && <span className="whitespace-nowrap">{dueDateMeta.label}</span>}
            </dd>
          </div>
        </dl>

        {hasMemo ? (
          <div
            data-testid="task-memo-box"
            tabIndex={0}
            role="region"
            aria-label={`${task.title} 메모`}
            className="h-[80px] overflow-x-hidden overflow-y-auto rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 md:h-[96px]"
          >
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 [overflow-wrap:anywhere]">
              {task.memo}
            </p>
          </div>
        ) : (
          <div
            data-testid="task-memo-box"
            className="flex h-[80px] items-center justify-center rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2 md:h-[96px]"
          >
            <p className="text-sm text-slate-400">{EMPTY_MEMO_MESSAGE}</p>
          </div>
        )}

        {hasTimeRecord && (
          <div className="space-y-1.5 rounded-md border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-slate-600">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>시간 기록 (KST)</span>
            </div>
            <dl className="grid grid-cols-1 gap-x-3 gap-y-1.5 sm:grid-cols-3">
              <div>
                <dt className="text-slate-500">시작 시각</dt>
                <dd className="mt-0.5 tabular-nums text-slate-900">
                  {task.startedAt ? formatKstDateTime(task.startedAt) : '-'}
                </dd>
              </div>
              {task.status === 'COMPLETED' && (
                <>
                  <div>
                    <dt className="text-slate-500">완료 시각</dt>
                    <dd className="mt-0.5 tabular-nums text-slate-900">
                      {task.completedAt ? formatKstDateTime(task.completedAt) : '-'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">소요 시간</dt>
                    <dd className="mt-0.5 font-medium tabular-nums text-slate-900">
                      {task.elapsedSeconds !== null ? formatElapsed(task.elapsedSeconds) : '-'}
                    </dd>
                  </div>
                </>
              )}
            </dl>
          </div>
        )}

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
              disabled={actionState.isReloading || actionState.isUpdating}
              onClick={() => onReloadTask(task.id)}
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
                disabled={actionState.isReloading || actionState.isUpdating}
                onClick={() => onReloadTask(task.id)}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {REFRESH_LABEL}
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-slate-100 pt-3">
        <span className="whitespace-nowrap text-[11px] font-normal tabular-nums text-slate-400">
          등록일 {formatKstDateTime(task.createdAt).slice(0, 10)}
        </span>
        {showFooter && (
          <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
            {showStatusButton && (
              <Button type="button" size="sm" disabled={isActionDisabled} onClick={() => onStatusChange(task)}>
                {actionState.isUpdating ? UPDATING_LABEL : actionLabel}
              </Button>
            )}
            {isAdmin && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onEditTask(task)}
                  aria-label={`${task.title} ${EDIT_LABEL}`}
                >
                  {EDIT_LABEL}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => onDeleteTask(task)}
                  aria-label={`${task.title} ${DELETE_LABEL}`}
                >
                  {DELETE_LABEL}
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
