'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useToast } from '@/components/web/toast-provider';
import { Button } from '@/components/web/ui/button';
import { type UiUserRole } from '@/lib/constants/ui.constants';
import type { TaskDetail } from '@/shared/task/task.types';

import { DeleteTaskDialog } from './delete-task-dialog';
import { TaskFilter } from './task-filter';
import { TaskFormDialog } from './task-form-dialog';
import { TaskList } from './task-list';
import {
  ASSIGNEE_QUERY_KEY,
  buildTasksHref,
  parseTaskStatusFilter,
  STATUS_QUERY_KEY,
  type TaskStatusFilterValue,
} from './task-route.constants';
import { sortTasks, type TaskSortOrder } from './task-sort';
import { TaskSortSelect } from './task-sort-select';
import { TaskStatusFilter, type TaskStatusCounts } from './task-status-filter';
import { useTaskCardActions } from './use-task-card-actions';
import { useTaskDialogs } from './use-task-dialogs';
import { useTaskList } from './use-task-list';

const PAGE_TITLE = '업무 목록';
const CREATE_BUTTON_LABEL = '+ 업무 등록';
const REFETCH_FAILED_WARNING = '변경은 저장되었으나 목록 새로고침에 실패했습니다.';
const KST_TIMEZONE_NOTICE = '모든 시간은 한국시간(KST) 기준으로 표시됩니다.';

export interface TasksWorkspaceCurrentUser {
  id: string;
  displayName: string;
  role: UiUserRole;
}

export interface TasksWorkspaceProps {
  currentUser: TasksWorkspaceCurrentUser;
  initialAssigneeId: string;
}

export function TasksWorkspace({ currentUser, initialAssigneeId }: TasksWorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { warning: showWarningToast } = useToast();

  const assigneeId = searchParams.get(ASSIGNEE_QUERY_KEY) ?? initialAssigneeId ?? '';
  const isAdmin = currentUser.role === 'ADMIN';
  const {
    tasks,
    users,
    isLoading,
    error,
    isUsersLoading,
    usersError,
    refetchTasks,
    refetchUsers,
    replaceTask,
    removeTask,
  } = useTaskList(assigneeId);

  const statusFilter = parseTaskStatusFilter(searchParams.get(STATUS_QUERY_KEY));
  const [sortOrder, setSortOrder] = useState<TaskSortOrder>('dueDate');

  const cardCurrentUser = useMemo(
    () => ({ id: currentUser.id, role: currentUser.role }),
    [currentUser.id, currentUser.role],
  );

  const statusCounts = useMemo<TaskStatusCounts>(() => {
    const counts: TaskStatusCounts = { ALL: tasks.length, PENDING: 0, IN_PROGRESS: 0, COMPLETED: 0 };
    for (const task of tasks) {
      counts[task.status] += 1;
    }
    return counts;
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const filtered = statusFilter === 'ALL' ? tasks : tasks.filter((task) => task.status === statusFilter);
    return sortTasks(filtered, sortOrder);
  }, [statusFilter, sortOrder, tasks]);

  const refreshTasksWithWarning = useCallback(
    async (options?: { silent?: boolean }): Promise<void> => {
      const refreshed = await refetchTasks(options);
      if (!refreshed) showWarningToast(REFETCH_FAILED_WARNING);
    },
    [refetchTasks, showWarningToast],
  );

  const handleSilentRefresh = useCallback(() => refreshTasksWithWarning({ silent: true }), [refreshTasksWithWarning]);

  const handleTaskMissing = useCallback(
    async (missingTaskId: string) => {
      removeTask(missingTaskId);
      await refreshTasksWithWarning({ silent: true });
    },
    [refreshTasksWithWarning, removeTask],
  );

  const { cardStates, handleStatusChange, reloadTask, clearCardState, pruneCardStates } = useTaskCardActions({
    onTaskUpdated: replaceTask,
    onAfterTaskMutated: handleSilentRefresh,
    onTaskMissing: handleTaskMissing,
  });

  const {
    formState,
    deleteTarget,
    handleOpenCreate,
    handleEditTask,
    handleDeleteTask,
    handleCloseForm,
    handleCloseDelete,
  } = useTaskDialogs({
    isAdmin,
    onTaskMissing: handleTaskMissing,
  });

  useEffect(() => {
    if (!isLoading && error === null) {
      pruneCardStates(new Set(tasks.map((task) => task.id)));
    }
  }, [error, isLoading, pruneCardStates, tasks]);

  const handleFilterChange = useCallback(
    (nextAssigneeId: string) => {
      router.replace(buildTasksHref(nextAssigneeId, statusFilter), { scroll: false });
    },
    [router, statusFilter],
  );

  const handleStatusFilterChange = (nextStatus: TaskStatusFilterValue) => {
    // URL에 상태를 보관해 대시보드 이동과 뒤로가기에 동일한 필터를 적용한다.
    window.history.replaceState(null, '', buildTasksHref(assigneeId, nextStatus));
  };

  const handleTaskSaved = useCallback(
    async (saved: TaskDetail) => {
      clearCardState(saved.id);
      replaceTask(saved);
      await refreshTasksWithWarning({ silent: true });
    },
    [clearCardState, refreshTasksWithWarning, replaceTask],
  );

  const handleRetryTasks = useCallback(() => void refetchTasks(), [refetchTasks]);
  const handleRetryUsers = useCallback(() => void refetchUsers(), [refetchUsers]);
  const handleCardStatusChange = useCallback((task: TaskDetail) => void handleStatusChange(task), [handleStatusChange]);
  const handleCardReload = useCallback((taskId: string) => void reloadTask(taskId), [reloadTask]);
  const handleCardEdit = useCallback((task: TaskDetail) => void handleEditTask(task), [handleEditTask]);

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{PAGE_TITLE}</h1>
          <TaskFilter
            users={users}
            currentUserId={currentUser.id}
            selectedAssigneeId={assigneeId}
            isUsersLoading={isUsersLoading}
            usersError={usersError}
            onChange={handleFilterChange}
            onRetryUsers={handleRetryUsers}
          />
        </div>
        {isAdmin && (
          <Button type="button" onClick={handleOpenCreate} className="self-start sm:self-end">
            {CREATE_BUTTON_LABEL}
          </Button>
        )}
      </header>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TaskStatusFilter selectedStatus={statusFilter} counts={statusCounts} onChange={handleStatusFilterChange} />
          <TaskSortSelect value={sortOrder} onChange={setSortOrder} />
        </div>
        <p className="text-xs text-slate-500">{KST_TIMEZONE_NOTICE}</p>
      </div>

      <TaskList
        tasks={filteredTasks}
        isLoading={isLoading}
        error={error}
        isFiltered={assigneeId.trim().length > 0 || statusFilter !== 'ALL'}
        currentUser={cardCurrentUser}
        cardStates={cardStates}
        onRetry={handleRetryTasks}
        onStatusChange={handleCardStatusChange}
        onReloadTask={handleCardReload}
        onEditTask={handleCardEdit}
        onDeleteTask={handleDeleteTask}
      />

      <TaskFormDialog
        open={formState.open}
        mode={formState.mode}
        initialTask={formState.task}
        users={users}
        onClose={handleCloseForm}
        onSaved={handleTaskSaved}
        onTaskMissing={handleSilentRefresh}
      />

      <DeleteTaskDialog target={deleteTarget} onClose={handleCloseDelete} onDeleted={handleSilentRefresh} />
    </section>
  );
}
