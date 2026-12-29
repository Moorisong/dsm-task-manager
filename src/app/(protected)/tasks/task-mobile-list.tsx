'use client';

import { ChevronDown, ChevronUp } from 'lucide-react';

import { StatusBadge } from '@/components/web/status-badge';
import { Button } from '@/components/web/ui/button';
import type { UiUserRole } from '@/lib/constants/ui.constants';
import { cn } from '@/lib/utils';
import type { TaskSummary } from '@/shared/task/task.types';

import { TaskDetailPanel } from './task-detail-panel';
import type { TaskDetailViewState } from './use-task-detail';

const EDIT_LABEL = '수정';
const DELETE_LABEL = '삭제';

export interface TaskMobileListProps {
  tasks: TaskSummary[];
  currentUser: { id: string; role: UiUserRole };
  expandedTaskId: string | null;
  detailState: TaskDetailViewState;
  onToggleTask: (taskId: string) => void;
  onReloadDetail: () => void;
  onStatusChange: () => void;
  onEditTask: (task: TaskSummary) => void;
  onDeleteTask: (task: TaskSummary) => void;
}

export function TaskMobileList({
  tasks,
  currentUser,
  expandedTaskId,
  detailState,
  onToggleTask,
  onReloadDetail,
  onStatusChange,
  onEditTask,
  onDeleteTask,
}: TaskMobileListProps) {
  const isAdmin = currentUser.role === 'ADMIN';

  return (
    <div className="space-y-3 md:hidden">
      {tasks.map((task) => {
        const isExpanded = expandedTaskId === task.id;
        const panelId = `task-detail-mobile-${task.id}`;
        const ToggleIcon = isExpanded ? ChevronUp : ChevronDown;

        return (
          <article
            key={task.id}
            className={cn(
              'min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs',
              isExpanded && 'border-slate-300',
            )}
          >
            <div className="min-w-0 p-3.5">
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-controls={panelId}
                onClick={() => onToggleTask(task.id)}
                className={cn(
                  'flex min-h-11 w-full min-w-0 items-start justify-between gap-2 rounded-sm text-left',
                  'transition-colors hover:text-blue-700 focus-visible:outline-none',
                  'focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2',
                )}
              >
                <span className="min-w-0 flex-1 break-words text-sm font-semibold leading-snug text-slate-900">
                  {task.title}
                </span>
                <ToggleIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              </button>

              <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="break-words">{task.assigneeName}</span>
                  <span className="tabular-nums text-slate-500">{task.dueDate}</span>
                </div>
                <StatusBadge status={task.status} />
              </div>

              {isAdmin && (
                <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-9 px-3"
                    aria-label={`${task.title} ${EDIT_LABEL}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onEditTask(task);
                    }}
                  >
                    {EDIT_LABEL}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="min-h-9 px-3"
                    aria-label={`${task.title} ${DELETE_LABEL}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onDeleteTask(task);
                    }}
                  >
                    {DELETE_LABEL}
                  </Button>
                </div>
              )}
            </div>

            {isExpanded && (
              <TaskDetailPanel
                taskId={task.id}
                panelId={panelId}
                detail={detailState.detail}
                isLoading={detailState.isLoading}
                loadError={detailState.loadError}
                isStale={detailState.isStale}
                needsRefresh={detailState.needsRefresh}
                isUpdating={detailState.isUpdating}
                actionError={detailState.actionError}
                currentUser={currentUser}
                onReload={onReloadDetail}
                onStatusChange={onStatusChange}
              />
            )}
          </article>
        );
      })}
    </div>
  );
}
