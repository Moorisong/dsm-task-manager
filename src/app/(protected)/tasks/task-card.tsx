'use client';

import { Calendar, Check, Pencil, Play, Trash2, User } from 'lucide-react';

import { StatusBadge } from '@/components/web/status-badge';
import { Button } from '@/components/web/ui/button';
import { STATUS_ACTION_LABEL, type UiUserRole } from '@/lib/constants/ui.constants';
import { cn } from '@/lib/utils';
import type { TaskDetail } from '@/shared/task/task.types';
import { formatKstDateTime } from '@/shared/time/format';

import { getDueDateMeta, toActionStatus, type TaskCardActionState } from './task-card-meta';
import { TaskCardAlertsSection, TaskTimeRecordSection } from './task-card-sections';
import { TaskMemo } from './task-memo';

const UPDATING_LABEL = '처리 중...';
const EDIT_LABEL = '수정';
const DELETE_LABEL = '삭제';

const CARD_ARTICLE_CLASS =
  'flex min-w-0 flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-xs';
const TITLE_TEXT_CLASS =
  'line-clamp-2 min-h-10 min-w-0 flex-1 break-words text-base font-semibold leading-5 text-slate-900 [overflow-wrap:anywhere]';
const CARD_ACTION_CLASS = 'h-11 gap-1.5 px-2.5 text-slate-600 sm:h-9';
const ICON_ACTION_CLASS = 'h-11 w-11 p-0 text-slate-600 sm:h-9 sm:w-9';
const ASSIGNEE_TEXT_CLASS = 'break-words font-medium text-slate-700 [overflow-wrap:anywhere]';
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
  const hasTimeRecord = task.status === 'IN_PROGRESS' || task.status === 'COMPLETED';
  const dueDateMeta = getDueDateMeta(task.dueDate, task.status);
  const isActionDisabled =
    actionState.isUpdating || actionState.isReloading || actionState.needsRefresh || actionState.isStale;

  return (
    <article aria-label={task.title} className={CARD_ARTICLE_CLASS}>
      <div className="min-w-0 space-y-2">
        <div className="flex items-start justify-between gap-2.5">
          <h2 className={TITLE_TEXT_CLASS} title={task.title}>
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
            <dd className={ASSIGNEE_TEXT_CLASS}>{task.assigneeName}</dd>
          </div>
          <div className="inline-flex min-w-0 items-center gap-1.5">
            <dt className={cn('inline-flex items-center gap-1 whitespace-nowrap', dueDateMeta.iconClass)}>
              <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="text-slate-500">마감일</span>
            </dt>
            <dd className={cn('flex flex-wrap items-center gap-x-1 tabular-nums', dueDateMeta.textClass)}>
              <span className="whitespace-nowrap">{task.dueDate}</span>
              {dueDateMeta.label && (
                <span className={cn('rounded px-1.5 py-0.5 whitespace-nowrap', dueDateMeta.badgeClass)}>
                  {dueDateMeta.label}
                </span>
              )}
            </dd>
          </div>
        </dl>

        <TaskMemo memo={task.memo} title={task.title} />

        <div className="min-h-[88px] xl:min-h-[68px]">
          {hasTimeRecord && (
            <TaskTimeRecordSection
              status={task.status}
              startedAt={task.startedAt}
              completedAt={task.completedAt}
              elapsedSeconds={task.elapsedSeconds}
            />
          )}
        </div>

        <TaskCardAlertsSection taskId={task.id} actionState={actionState} onReloadTask={onReloadTask} />
      </div>

      <div className="flex min-h-[53px] flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-slate-100 pt-2 sm:min-h-[45px]">
        <span className="whitespace-nowrap text-[11px] font-normal tabular-nums text-slate-400">
          등록일 {formatKstDateTime(task.createdAt).slice(0, 10)}
        </span>
        {showFooter && (
          <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
            {showStatusButton && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={CARD_ACTION_CLASS}
                disabled={isActionDisabled}
                onClick={() => onStatusChange(task)}
              >
                {nextStatus === 'IN_PROGRESS' ? (
                  <Play size={14} aria-hidden="true" />
                ) : (
                  <Check size={14} aria-hidden="true" />
                )}
                {actionState.isUpdating ? UPDATING_LABEL : actionLabel}
              </Button>
            )}
            {isAdmin && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={ICON_ACTION_CLASS}
                  onClick={() => onEditTask(task)}
                  aria-label={`${task.title} ${EDIT_LABEL}`}
                  title={EDIT_LABEL}
                >
                  <Pencil size={16} aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={cn(ICON_ACTION_CLASS, 'hover:bg-red-50 hover:text-red-700')}
                  onClick={() => onDeleteTask(task)}
                  aria-label={`${task.title} ${DELETE_LABEL}`}
                  title={DELETE_LABEL}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
