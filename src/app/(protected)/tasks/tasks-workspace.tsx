'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useToast } from '@/components/web/toast-provider';
import { Button } from '@/components/web/ui/button';
import { isCanceledError, parseApiError } from '@/lib/api/api-error';
import { apiClient } from '@/lib/api/axios-client';
import { READ_TIMEOUT_MS, ROUTE_PATHS, TASK_MESSAGES, type UiUserRole } from '@/lib/constants/ui.constants';
import type { TaskDetail, TaskSummary } from '@/shared/task/task.types';

import { DeleteTaskDialog } from './delete-task-dialog';
import { TaskDetailDialog } from './task-detail-dialog';
import { TaskFilter } from './task-filter';
import { TaskFormDialog } from './task-form-dialog';
import { TaskList } from './task-list';
import { isRecord, isTaskStatus, useTaskList } from './use-task-list';

const ASSIGNEE_QUERY_KEY = 'assigneeId';
const TASKS_API_PATH = '/api/tasks';
const PAGE_TITLE = '업무 목록';
const CREATE_BUTTON_LABEL = '+ 업무 등록';
const REFETCH_FAILED_WARNING = '변경은 저장되었으나 목록 새로고침에 실패했습니다.';
const EDIT_FETCH_FAILED_MESSAGE = '업무 상세 정보를 불러오지 못했습니다.';

export interface TasksWorkspaceCurrentUser {
  id: string;
  displayName: string;
  role: UiUserRole;
}

export interface TasksWorkspaceProps {
  currentUser: TasksWorkspaceCurrentUser;
  initialAssigneeId: string;
}

interface TaskFormState {
  open: boolean;
  mode: 'create' | 'edit';
  task: TaskDetail | null;
}

interface DeleteTaskTarget {
  id: string;
  title: string;
  version: number;
}

const CLOSED_FORM_STATE: TaskFormState = { open: false, mode: 'create', task: null };

function isTaskDetail(value: unknown): value is TaskDetail {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.assigneeId === 'string' &&
    typeof value.assigneeName === 'string' &&
    typeof value.dueDate === 'string' &&
    isTaskStatus(value.status) &&
    typeof value.version === 'number' &&
    (value.memo === null || typeof value.memo === 'string') &&
    (value.startedAt === null || typeof value.startedAt === 'string') &&
    (value.completedAt === null || typeof value.completedAt === 'string') &&
    (value.elapsedSeconds === null || typeof value.elapsedSeconds === 'number')
  );
}

function extractTaskDetail(data: unknown): TaskDetail | null {
  return isRecord(data) && isTaskDetail(data.task) ? data.task : null;
}

export function TasksWorkspace({ currentUser, initialAssigneeId }: TasksWorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { error: showErrorToast, warning: showWarningToast } = useToast();

  const assigneeId = searchParams.get(ASSIGNEE_QUERY_KEY) ?? initialAssigneeId ?? '';
  const isAdmin = currentUser.role === 'ADMIN';

  const { tasks, users, isLoading, error, isUsersLoading, usersError, refetchTasks, refetchUsers } =
    useTaskList(assigneeId);

  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [formState, setFormState] = useState<TaskFormState>(CLOSED_FORM_STATE);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTaskTarget | null>(null);

  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const editAbortRef = useRef<AbortController | null>(null);
  const editRequestSeqRef = useRef(0);

  const detailCurrentUser = useMemo(
    () => ({ id: currentUser.id, role: currentUser.role }),
    [currentUser.id, currentUser.role],
  );

  useEffect(() => {
    return () => {
      editAbortRef.current?.abort();
    };
  }, []);

  const captureTriggerFocus = useCallback(() => {
    if (typeof document !== 'undefined') {
      lastTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
  }, []);

  const restoreTriggerFocus = useCallback(() => {
    const trigger = lastTriggerRef.current;
    lastTriggerRef.current = null;
    if (!trigger) {
      return;
    }

    requestAnimationFrame(() => {
      if (trigger.isConnected) {
        trigger.focus();
      }
    });
  }, []);

  const refreshTasksWithWarning = useCallback(async (): Promise<void> => {
    const refreshed = await refetchTasks();
    if (!refreshed) {
      showWarningToast(REFETCH_FAILED_WARNING);
    }
  }, [refetchTasks, showWarningToast]);

  const handleFilterChange = useCallback(
    (nextAssigneeId: string) => {
      const targetUrl = nextAssigneeId
        ? `${ROUTE_PATHS.TASKS}?${ASSIGNEE_QUERY_KEY}=${encodeURIComponent(nextAssigneeId)}`
        : ROUTE_PATHS.TASKS;
      router.replace(targetUrl, { scroll: false });
    },
    [router],
  );

  const handleOpenCreate = useCallback(() => {
    if (!isAdmin) {
      return;
    }
    editAbortRef.current?.abort();
    captureTriggerFocus();
    setFormState({ open: true, mode: 'create', task: null });
  }, [captureTriggerFocus, isAdmin]);

  const handleSelectTask = useCallback(
    (taskId: string) => {
      captureTriggerFocus();
      setDetailTaskId(taskId);
    },
    [captureTriggerFocus],
  );

  const handleEditTask = useCallback(
    async (task: TaskSummary) => {
      if (!isAdmin) {
        return;
      }

      captureTriggerFocus();
      editAbortRef.current?.abort();
      const controller = new AbortController();
      editAbortRef.current = controller;
      const seq = editRequestSeqRef.current + 1;
      editRequestSeqRef.current = seq;

      try {
        const response = await apiClient.get<unknown>(`${TASKS_API_PATH}/${encodeURIComponent(task.id)}`, {
          timeout: READ_TIMEOUT_MS,
          signal: controller.signal,
        });
        if (seq !== editRequestSeqRef.current) {
          return;
        }

        const detail = extractTaskDetail(response.data);
        if (!detail) {
          showErrorToast(EDIT_FETCH_FAILED_MESSAGE);
          return;
        }
        setFormState({ open: true, mode: 'edit', task: detail });
      } catch (err: unknown) {
        if (isCanceledError(err) || seq !== editRequestSeqRef.current) {
          return;
        }

        const parsed = parseApiError(err);
        if (parsed.status === 404) {
          showErrorToast(TASK_MESSAGES.NOT_FOUND);
          await refetchTasks();
          return;
        }
        showErrorToast(parsed.message);
      }
    },
    [captureTriggerFocus, isAdmin, refetchTasks, showErrorToast],
  );

  const handleDeleteTask = useCallback(
    (task: TaskSummary) => {
      if (!isAdmin) {
        return;
      }
      captureTriggerFocus();
      setDeleteTarget({ id: task.id, title: task.title, version: task.version });
    },
    [captureTriggerFocus, isAdmin],
  );

  const handleCloseDetail = useCallback(() => {
    setDetailTaskId(null);
    restoreTriggerFocus();
  }, [restoreTriggerFocus]);

  const handleCloseForm = useCallback(() => {
    setFormState(CLOSED_FORM_STATE);
    restoreTriggerFocus();
  }, [restoreTriggerFocus]);

  const handleCloseDelete = useCallback(() => {
    setDeleteTarget(null);
    restoreTriggerFocus();
  }, [restoreTriggerFocus]);

  const handleTaskSaved = useCallback(async () => {
    await refreshTasksWithWarning();
  }, [refreshTasksWithWarning]);

  const handleRetryTasks = useCallback(() => {
    void refetchTasks();
  }, [refetchTasks]);

  const handleRetryUsers = useCallback(() => {
    void refetchUsers();
  }, [refetchUsers]);

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{PAGE_TITLE}</h1>
          <TaskFilter
            users={users}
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

      <TaskList
        tasks={tasks}
        isLoading={isLoading}
        error={error}
        isFiltered={assigneeId.trim().length > 0}
        userRole={currentUser.role}
        onRetry={handleRetryTasks}
        onSelectTask={handleSelectTask}
        onEditTask={(task) => {
          void handleEditTask(task);
        }}
        onDeleteTask={handleDeleteTask}
      />

      <TaskDetailDialog
        taskId={detailTaskId}
        currentUser={detailCurrentUser}
        onClose={handleCloseDetail}
        onTaskChanged={refreshTasksWithWarning}
        onTaskMissing={refreshTasksWithWarning}
      />

      <TaskFormDialog
        open={formState.open} mode={formState.mode} initialTask={formState.task}
        users={users} onClose={handleCloseForm} onSaved={handleTaskSaved} onTaskMissing={refreshTasksWithWarning}
      />

      <DeleteTaskDialog target={deleteTarget} onClose={handleCloseDelete} onDeleted={refreshTasksWithWarning} />
    </section>
  );
}
