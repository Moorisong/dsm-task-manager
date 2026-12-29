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
import { extractTaskDetail } from './task-detail-guard';
import { TaskFilter } from './task-filter';
import { TaskFormDialog } from './task-form-dialog';
import { TaskList } from './task-list';
import { useTaskDetail, type TaskDetailViewState } from './use-task-detail';
import { useTaskList } from './use-task-list';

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

export function TasksWorkspace({ currentUser, initialAssigneeId }: TasksWorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { error: showErrorToast, warning: showWarningToast } = useToast();

  const assigneeId = searchParams.get(ASSIGNEE_QUERY_KEY) ?? initialAssigneeId ?? '';
  const isAdmin = currentUser.role === 'ADMIN';
  const { tasks, users, isLoading, error, isUsersLoading, usersError, refetchTasks, refetchUsers } =
    useTaskList(assigneeId);

  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [formState, setFormState] = useState<TaskFormState>(CLOSED_FORM_STATE);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTaskTarget | null>(null);

  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const editAbortRef = useRef<AbortController | null>(null);
  const editRequestSeqRef = useRef(0);

  const detailCurrentUser = useMemo(
    () => ({ id: currentUser.id, role: currentUser.role }),
    [currentUser.id, currentUser.role],
  );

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
      setExpandedTaskId((prev) => (prev === missingTaskId ? null : prev));
      await refreshTasksWithWarning({ silent: true });
    },
    [refreshTasksWithWarning],
  );

  const {
    detail,
    isLoading: isDetailLoading,
    loadError: detailLoadError,
    isStale: isDetailStale,
    needsRefresh: detailNeedsRefresh,
    actionError: detailActionError,
    isUpdating: isDetailUpdating,
    reloadDetail,
    syncEditedTask,
    handleStatusChange: changeTaskStatus,
  } = useTaskDetail({ expandedTaskId, onTaskChanged: handleSilentRefresh, onTaskMissing: handleTaskMissing });

  const detailState = useMemo<TaskDetailViewState>(
    () => ({
      detail,
      isLoading: isDetailLoading,
      loadError: detailLoadError,
      isStale: isDetailStale,
      needsRefresh: detailNeedsRefresh,
      actionError: detailActionError,
      isUpdating: isDetailUpdating,
    }),
    [detail, isDetailLoading, detailLoadError, isDetailStale, detailNeedsRefresh, detailActionError, isDetailUpdating],
  );

  useEffect(() => {
    if (!isLoading && error === null && expandedTaskId !== null) {
      if (!tasks.some((task) => task.id === expandedTaskId)) setExpandedTaskId(null);
    }
  }, [error, expandedTaskId, isLoading, tasks]);

  useEffect(() => () => editAbortRef.current?.abort(), []);

  const captureTriggerFocus = useCallback(() => {
    if (typeof document !== 'undefined') {
      lastTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
  }, []);

  const restoreTriggerFocus = useCallback(() => {
    const trigger = lastTriggerRef.current;
    lastTriggerRef.current = null;
    if (!trigger) return;
    requestAnimationFrame(() => {
      if (trigger.isConnected) trigger.focus();
    });
  }, []);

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
    if (!isAdmin) return;
    editAbortRef.current?.abort();
    captureTriggerFocus();
    setFormState({ open: true, mode: 'create', task: null });
  }, [captureTriggerFocus, isAdmin]);

  const handleToggleTask = useCallback((taskId: string) => {
    setExpandedTaskId((prev) => (prev === taskId ? null : taskId));
  }, []);

  const handleEditTask = useCallback(
    async (task: TaskSummary) => {
      if (!isAdmin) return;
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
        if (seq !== editRequestSeqRef.current) return;
        const fetched = extractTaskDetail(response.data);
        if (!fetched) {
          showErrorToast(EDIT_FETCH_FAILED_MESSAGE);
          return;
        }
        setFormState({ open: true, mode: 'edit', task: fetched });
      } catch (err: unknown) {
        if (isCanceledError(err) || seq !== editRequestSeqRef.current) return;
        const parsed = parseApiError(err);
        if (parsed.status === 404) {
          showErrorToast(TASK_MESSAGES.NOT_FOUND);
          await refetchTasks({ silent: true });
          return;
        }
        showErrorToast(parsed.message);
      }
    },
    [captureTriggerFocus, isAdmin, refetchTasks, showErrorToast],
  );

  const handleDeleteTask = useCallback(
    (task: TaskSummary) => {
      if (!isAdmin) return;
      captureTriggerFocus();
      setDeleteTarget({ id: task.id, title: task.title, version: task.version });
    },
    [captureTriggerFocus, isAdmin],
  );

  const handleTaskSaved = useCallback(
    async (saved: TaskDetail) => {
      syncEditedTask(saved);
      await refreshTasksWithWarning({ silent: true });
    },
    [refreshTasksWithWarning, syncEditedTask],
  );

  const handleCloseForm = useCallback(() => {
    setFormState(CLOSED_FORM_STATE);
    restoreTriggerFocus();
  }, [restoreTriggerFocus]);

  const handleCloseDelete = useCallback(() => {
    setDeleteTarget(null);
    restoreTriggerFocus();
  }, [restoreTriggerFocus]);

  const handleReloadDetail = useCallback(() => void reloadDetail(), [reloadDetail]);
  const handleStatusChange = useCallback(() => {
    if (detail) void changeTaskStatus(detail);
  }, [changeTaskStatus, detail]);
  const handleRetryTasks = useCallback(() => void refetchTasks(), [refetchTasks]);
  const handleRetryUsers = useCallback(() => void refetchUsers(), [refetchUsers]);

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
        currentUser={detailCurrentUser}
        expandedTaskId={expandedTaskId}
        detailState={detailState}
        onRetry={handleRetryTasks}
        onToggleTask={handleToggleTask}
        onReloadDetail={handleReloadDetail}
        onStatusChange={handleStatusChange}
        onEditTask={(task) => void handleEditTask(task)}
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
