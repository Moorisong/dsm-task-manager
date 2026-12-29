'use client';

import { Calendar, User } from 'lucide-react';

import { StatusBadge } from '@/components/web/status-badge';
import { Button } from '@/components/web/ui/button';
import { STATUS_ACTION_LABEL, type UiUserRole } from '@/lib/constants/ui.constants';
import { cn } from '@/lib/utils';
import type { TaskDetail } from '@/shared/task/task.types';
import { formatKstDateTime } from '@/shared/time/format';

import { getDueDateMeta, toActionStatus, type TaskCardActionState } from './task-card-meta';
import { TaskCardAlertsSection, TaskTimeRecordSection } from './task-card-sections';

const EMPTY_MEMO_MESSAGE = '등록된 메모가 없습니다.';
const UPDATING_LABEL = '처리 중...';
const EDIT_LABEL = '수정';
const DELETE_LABEL = '삭제';

const CARD_ARTICLE_CLASS =
  'flex h-full min-w-0 flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-xs';
const TITLE_TEXT_CLASS =
  'min-w-0 flex-1 break-words text-base font-semibold leading-snug text-slate-900 [overflow-wrap:anywhere]';
const ASSIGNEE_TEXT_CLASS = 'break-words font-medium text-slate-700 [overflow-wrap:anywhere]';
const MEMO_BOX_SCROLL_CLASS =
  'h-[80px] overflow-x-hidden overflow-y-auto rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2 ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 ' +
  'md:h-[96px]';
const MEMO_TEXT_CLASS =
  'whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 [overflow-wrap:anywhere]';
const EMPTY_MEMO_BOX_CLASS =
  'flex h-[80px] items-center justify-center rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2 md:h-[96px]';

export interface TaskCardProps {
  task: TaskDetail;
  currentUser: { id: string; role: UiUserRole };
  actionState: TaskCardActionState;
  onStatusChange: (task: TaskDetail) => void;
  onReloadTask: (taskId: string) => void;
  onEditTask: (task: TaskDetail) => void;
  onDeleteTask: (task: TaskDetail) => void;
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
  const isActionDisabled =
    actionState.isUpdating || actionState.isReloading || actionState.needsRefresh || actionState.isStale;

  return (
    <article aria-label={task.title} className={CARD_ARTICLE_CLASS}>
      <div className="min-w-0 space-y-3">
        <div className="flex items-start justify-between gap-2.5">
          <h2 className={TITLE_TEXT_CLASS}>{task.title}</h2>
          <StatusBadge status={task.status} className="shrink-0" />
        </div>

        <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
          <div className="inline-flex min-w-0 items-center gap-1.5">
            <dt className="inline-flex items-center text-slate-400">
              <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="sr-only">담당자</span>
            </dt>
            <dd className={ASSIGNEE_TEXT_CLASS}>{task.assigneeName}</dd>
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
            className={MEMO_BOX_SCROLL_CLASS}
          >
            <p className={MEMO_TEXT_CLASS}>{task.memo}</p>
          </div>
        ) : (
          <div data-testid="task-memo-box" className={EMPTY_MEMO_BOX_CLASS}>
            <p className="text-sm text-slate-400">{EMPTY_MEMO_MESSAGE}</p>
          </div>
        )}

        {hasTimeRecord && (
          <TaskTimeRecordSection
            status={task.status}
            startedAt={task.startedAt}
            completedAt={task.completedAt}
            elapsedSeconds={task.elapsedSeconds}
          />
        )}

        <TaskCardAlertsSection taskId={task.id} actionState={actionState} onReloadTask={onReloadTask} />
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
