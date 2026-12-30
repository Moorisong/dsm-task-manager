'use client';

import { Button } from '@/components/web/ui/button';
import { TASK_MESSAGES, type UiUserRole } from '@/lib/constants/ui.constants';
import type { TaskDetail } from '@/shared/task/task.types';

import { TaskCard } from './task-card';
import { IDLE_TASK_CARD_ACTION_STATE, type TaskCardActionState } from './use-task-card-actions';

const LOADING_MESSAGE = '업무 목록을 불러오는 중입니다...';
const RETRY_LABEL = '다시 시도';
const SKELETON_CARD_KEYS = ['card-1', 'card-2', 'card-3', 'card-4'] as const;

export interface TaskListProps {
  tasks: TaskDetail[];
  isLoading: boolean;
  error: string | null;
  isFiltered: boolean;
  currentUser: { id: string; role: UiUserRole };
  cardStates: ReadonlyMap<string, TaskCardActionState>;
  onRetry: () => void;
  onStatusChange: (task: TaskDetail) => void;
  onReloadTask: (taskId: string) => void;
  onEditTask: (task: TaskDetail) => void;
  onDeleteTask: (task: TaskDetail) => void;
}

export function TaskList({
  tasks,
  isLoading,
  error,
  isFiltered,
  currentUser,
  cardStates,
  onRetry,
  onStatusChange,
  onReloadTask,
  onEditTask,
  onDeleteTask,
}: TaskListProps) {
  if (isLoading) {
    return (
      <div role="status" aria-live="polite" className="space-y-3">
        <p className="text-sm text-slate-600">{LOADING_MESSAGE}</p>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2" aria-hidden="true">
          {SKELETON_CARD_KEYS.map((key) => (
            <div key={key} className="h-32 animate-pulse rounded-lg border border-slate-200 bg-white p-4">
              <div className="h-5 w-2/3 rounded bg-slate-100" />
              <div className="mt-3 h-3 w-1/3 rounded bg-slate-100" />
              <div className="mt-3 h-8 rounded bg-slate-100" />
            </div>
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
    <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 lg:items-stretch">
      {tasks.map((task) => (
        <TaskCard
          key={task.id}
          task={task}
          currentUser={currentUser}
          actionState={cardStates.get(task.id) ?? IDLE_TASK_CARD_ACTION_STATE}
          onStatusChange={onStatusChange}
          onReloadTask={onReloadTask}
          onEditTask={onEditTask}
          onDeleteTask={onDeleteTask}
        />
      ))}
    </div>
  );
}
