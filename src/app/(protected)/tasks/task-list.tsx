'use client';

import { StatusBadge } from '@/components/web/status-badge';
import { Button } from '@/components/web/ui/button';
import { TASK_MESSAGES, type UiUserRole } from '@/lib/constants/ui.constants';
import { cn } from '@/lib/utils';
import type { TaskSummary } from '@/shared/task/task.types';

const LOADING_MESSAGE = '업무 목록을 불러오는 중입니다...';
const RETRY_LABEL = '다시 시도';
const EDIT_LABEL = '수정';
const DELETE_LABEL = '삭제';
const SKELETON_ROW_KEYS = ['row-1', 'row-2', 'row-3'] as const;

export interface TaskListProps {
  tasks: TaskSummary[];
  isLoading: boolean;
  error: string | null;
  isFiltered: boolean;
  userRole: UiUserRole;
  onRetry: () => void;
  onSelectTask: (taskId: string) => void;
  onEditTask: (task: TaskSummary) => void;
  onDeleteTask: (task: TaskSummary) => void;
}

export function TaskList({
  tasks,
  isLoading,
  error,
  isFiltered,
  userRole,
  onRetry,
  onSelectTask,
  onEditTask,
  onDeleteTask,
}: TaskListProps) {
  const isAdmin = userRole === 'ADMIN';

  if (isLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-lg border border-slate-200 bg-white p-6 shadow-xs"
      >
        <p className="mb-4 text-sm text-slate-600">{LOADING_MESSAGE}</p>
        <div className="space-y-3" aria-hidden="true">
          {SKELETON_ROW_KEYS.map((key) => (
            <div key={key} className="h-10 animate-pulse rounded-md bg-slate-100" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-col items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-10 text-center"
      >
        <p className="text-sm text-red-800">{error}</p>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          {RETRY_LABEL}
        </Button>
      </div>
    );
  }

  if (tasks.length === 0) {
    const emptyMessage = isFiltered ? TASK_MESSAGES.EMPTY_FILTERED_LIST : TASK_MESSAGES.EMPTY_LIST;

    return (
      <div className="rounded-lg border border-slate-200 bg-white px-4 py-14 text-center shadow-xs">
        <p className="text-sm text-slate-600">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-xs">
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
          <tr>
            <th scope="col" className="px-4 py-3">
              업무명
            </th>
            <th scope="col" className="w-36 px-4 py-3">
              담당자
            </th>
            <th scope="col" className="w-32 px-4 py-3">
              마감일
            </th>
            <th scope="col" className="w-28 px-4 py-3">
              상태
            </th>
            {isAdmin && (
              <th scope="col" className="w-36 px-4 py-3 text-right">
                관리
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {tasks.map((task) => (
            <tr key={task.id} className="transition-colors hover:bg-slate-50/80">
              <td className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => onSelectTask(task.id)}
                  className={cn(
                    'rounded-sm text-left font-medium text-slate-900 transition-colors',
                    'hover:text-blue-700 hover:underline focus-visible:outline-none',
                    'focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2',
                  )}
                >
                  {task.title}
                </button>
              </td>
              <td className="px-4 py-3 text-slate-700">{task.assigneeName}</td>
              <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">{task.dueDate}</td>
              <td className="px-4 py-3">
                <StatusBadge status={task.status} />
              </td>
              {isAdmin && (
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center justify-end gap-1.5">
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
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
