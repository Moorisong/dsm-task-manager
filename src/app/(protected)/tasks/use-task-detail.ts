'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useToast } from '@/components/web/toast-provider';
import { isCanceledError, parseApiError } from '@/lib/api/api-error';
import { apiClient } from '@/lib/api/axios-client';
import {
  AUTH_ERROR_MESSAGES,
  READ_TIMEOUT_MS,
  TASK_MESSAGES,
  WRITE_TIMEOUT_MS,
  type UiTaskActionStatus,
} from '@/lib/constants/ui.constants';
import { getNextStatus } from '@/shared/task/task-status';
import type { NotificationResult, TaskDetail } from '@/shared/task/task.types';

const STATUS_STARTED_MSG = '업무 상태가 진행중으로 변경되었습니다.';
const STATUS_COMPLETED_MSG = '업무가 완료되었습니다.';

export interface UseTaskDetailOptions {
  expandedTaskId: string | null;
  onTaskChanged: () => Promise<void> | void;
  onTaskMissing: (missingTaskId: string) => Promise<void> | void;
}

export interface TaskDetailViewState {
  detail: TaskDetail | null;
  isLoading: boolean;
  loadError: string | null;
  isStale: boolean;
  needsRefresh: boolean;
  actionError: string | null;
  isUpdating: boolean;
}

export interface UseTaskDetailResult extends TaskDetailViewState {
  reloadDetail: (options?: { keepActionError?: boolean }) => Promise<void>;
  syncEditedTask: (saved: TaskDetail) => void;
  handleStatusChange: (targetTask: TaskDetail) => Promise<void>;
}

interface DetailState {
  taskId: string | null;
  detail: TaskDetail | null;
  isLoading: boolean;
  loadError: string | null;
  isStale: boolean;
  needsRefresh: boolean;
  actionError: string | null;
  updatingTaskId: string | null;
}

const INITIAL_STATE: DetailState = {
  taskId: null,
  detail: null,
  isLoading: false,
  loadError: null,
  isStale: false,
  needsRefresh: false,
  actionError: null,
  updatingTaskId: null,
};

function toActionStatus(status: TaskDetail['status']): UiTaskActionStatus | null {
  const next = getNextStatus(status);
  return next === 'IN_PROGRESS' || next === 'COMPLETED' ? next : null;
}

function getBackgroundErrorMessage(status: number | null): string {
  if (status === 409) return TASK_MESSAGES.STATUS_CONFLICT;
  if (status === 403) return TASK_MESSAGES.STATUS_FORBIDDEN;
  if (status === 401) return AUTH_ERROR_MESSAGES.SESSION_EXPIRED;
  return TASK_MESSAGES.STATUS_UNCONFIRMED;
}

export function useTaskDetail({
  expandedTaskId,
  onTaskChanged,
  onTaskMissing,
}: UseTaskDetailOptions): UseTaskDetailResult {
  const toast = useToast();
  const [state, setState] = useState<DetailState>(INITIAL_STATE);

  const stateRef = useRef<DetailState>(state);
  stateRef.current = state;
  const abortRef = useRef<AbortController | null>(null);
  const loadSeqRef = useRef(0);
  const activeTaskIdRef = useRef<string | null>(expandedTaskId);
  const updatingTaskIdsRef = useRef<Set<string>>(new Set());
  const callbacksRef = useRef({ onTaskChanged, onTaskMissing });
  callbacksRef.current = { onTaskChanged, onTaskMissing };

  const notifyTaskMissing = useCallback(
    async (missingTaskId: string) => {
      try {
        await callbacksRef.current.onTaskMissing(missingTaskId);
      } catch {
        toast.error(TASK_MESSAGES.RELOAD_FAILED);
      }
    },
    [toast],
  );

  const loadDetail = useCallback(
    async (targetId: string, options?: { clearActionState?: boolean }) => {
      const clearActionState = options?.clearActionState ?? true;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = loadSeqRef.current + 1;
      loadSeqRef.current = seq;
      setState((prev) => ({
        ...prev,
        taskId: targetId,
        isLoading: true,
        loadError: null,
        ...(clearActionState ? { actionError: null } : {}),
      }));
      const isCurrent = () =>
        !controller.signal.aborted && seq === loadSeqRef.current && activeTaskIdRef.current === targetId;

      try {
        const res = await apiClient.get<{ task: TaskDetail }>(`/api/tasks/${encodeURIComponent(targetId)}`, {
          timeout: READ_TIMEOUT_MS,
          signal: controller.signal,
        });
        if (!isCurrent()) return;
        setState((prev) => ({
          ...prev,
          taskId: targetId,
          detail: res.data.task,
          loadError: null,
          isStale: false,
          needsRefresh: false,
          ...(clearActionState ? { actionError: null } : {}),
        }));
      } catch (err: unknown) {
        if (isCanceledError(err) || !isCurrent()) return;
        const parsed = parseApiError(err);
        if (parsed.status === 404) {
          toast.error(TASK_MESSAGES.NOT_FOUND);
          await notifyTaskMissing(targetId);
          return;
        }
        const message = parsed.status === 401 ? AUTH_ERROR_MESSAGES.SESSION_EXPIRED : parsed.message;
        setState((prev) => ({
          ...prev,
          loadError: message,
          ...(prev.detail ? { isStale: true, needsRefresh: true } : {}),
        }));
      } finally {
        if (isCurrent()) setState((prev) => ({ ...prev, isLoading: false }));
      }
    },
    [notifyTaskMissing, toast],
  );

  useEffect(() => {
    activeTaskIdRef.current = expandedTaskId;
    abortRef.current?.abort();
    abortRef.current = null;
    loadSeqRef.current += 1;

    if (expandedTaskId === null) {
      setState(INITIAL_STATE);
      return;
    }
    setState({
      ...INITIAL_STATE,
      taskId: expandedTaskId,
      isLoading: true,
      updatingTaskId: updatingTaskIdsRef.current.has(expandedTaskId) ? expandedTaskId : null,
    });
    void loadDetail(expandedTaskId, { clearActionState: true });
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [expandedTaskId, loadDetail]);

  const reloadDetail = useCallback(
    async (options?: { keepActionError?: boolean }) => {
      const targetId = activeTaskIdRef.current;
      if (!targetId) return;
      await loadDetail(targetId, { clearActionState: !options?.keepActionError });
    },
    [loadDetail],
  );

  const syncEditedTask = useCallback((saved: TaskDetail) => {
    if (activeTaskIdRef.current !== saved.id) return;
    abortRef.current?.abort();
    abortRef.current = null;
    loadSeqRef.current += 1;
    setState((prev) => ({
      ...prev,
      taskId: saved.id,
      detail: saved,
      isLoading: false,
      loadError: null,
      isStale: false,
      needsRefresh: false,
      actionError: null,
    }));
  }, []);

  const handleStatusChange = useCallback(
    async (targetTask: TaskDetail) => {
      const current = stateRef.current;
      if (
        !targetTask ||
        updatingTaskIdsRef.current.has(targetTask.id) ||
        current.isLoading ||
        current.needsRefresh ||
        current.isStale
      )
        return;
      const nextStatus = toActionStatus(targetTask.status);
      if (!nextStatus) return;

      const targetId = targetTask.id;
      updatingTaskIdsRef.current.add(targetId);
      if (activeTaskIdRef.current === targetId) {
        setState((prev) => ({ ...prev, updatingTaskId: targetId, actionError: null }));
      }

      try {
        const res = await apiClient.patch<{ task: TaskDetail; notification: NotificationResult }>(
          `/api/tasks/${encodeURIComponent(targetId)}/status`,
          { status: nextStatus, version: targetTask.version },
          { timeout: WRITE_TIMEOUT_MS },
        );
        if (activeTaskIdRef.current === targetId) {
          setState((prev) => ({
            ...prev,
            detail: res.data.task,
            isStale: false,
            needsRefresh: false,
            loadError: null,
            actionError: null,
          }));
        }
        if (res.data.notification === 'failed') {
          toast.warning(TASK_MESSAGES.NOTIFICATION_FAILED);
        } else {
          toast.success(nextStatus === 'COMPLETED' ? STATUS_COMPLETED_MSG : STATUS_STARTED_MSG);
        }
        try {
          await callbacksRef.current.onTaskChanged();
        } catch {
          toast.error(TASK_MESSAGES.RELOAD_FAILED);
        }
      } catch (err: unknown) {
        const parsed = parseApiError(err);
        if (parsed.status === 404) {
          toast.error(TASK_MESSAGES.NOT_FOUND);
          await notifyTaskMissing(targetId);
          return;
        }
        if (activeTaskIdRef.current !== targetId) {
          toast.error(getBackgroundErrorMessage(parsed.status));
          return;
        }
        if (parsed.status === 409 || parsed.status === 403) {
          const msg = parsed.status === 409 ? TASK_MESSAGES.STATUS_CONFLICT : TASK_MESSAGES.STATUS_FORBIDDEN;
          setState((prev) => ({ ...prev, actionError: msg, needsRefresh: true, isStale: true }));
          void reloadDetail({ keepActionError: true });
          return;
        }
        const msg = parsed.status === 401 ? AUTH_ERROR_MESSAGES.SESSION_EXPIRED : TASK_MESSAGES.STATUS_UNCONFIRMED;
        setState((prev) => ({ ...prev, actionError: msg, needsRefresh: true, isStale: true }));
      } finally {
        updatingTaskIdsRef.current.delete(targetId);
        if (activeTaskIdRef.current === targetId) {
          setState((prev) => ({ ...prev, updatingTaskId: null }));
        }
      }
    },
    [notifyTaskMissing, reloadDetail, toast],
  );

  const isForActive = expandedTaskId !== null && state.taskId === expandedTaskId;
  return {
    detail: isForActive ? state.detail : null,
    isLoading: isForActive ? state.isLoading : expandedTaskId !== null,
    loadError: isForActive ? state.loadError : null,
    isStale: isForActive ? state.isStale : false,
    needsRefresh: isForActive ? state.needsRefresh : false,
    actionError: isForActive ? state.actionError : null,
    isUpdating: expandedTaskId !== null && state.updatingTaskId === expandedTaskId,
    reloadDetail,
    syncEditedTask,
    handleStatusChange,
  };
}
