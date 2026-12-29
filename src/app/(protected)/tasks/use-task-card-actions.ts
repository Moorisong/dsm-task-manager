'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useToast } from '@/components/web/toast-provider';
import { isCanceledError, parseApiError } from '@/lib/api/api-error';
import { apiClient } from '@/lib/api/axios-client';
import { AUTH_ERROR_MESSAGES, READ_TIMEOUT_MS, TASK_MESSAGES, WRITE_TIMEOUT_MS } from '@/lib/constants/ui.constants';
import type { NotificationResult, TaskDetail } from '@/shared/task/task.types';

import {
  IDLE_TASK_CARD_ACTION_STATE,
  toActionStatus,
  withCardStateEntry,
  withoutCardStateEntry,
  type TaskCardActionState,
  type TaskCardStateMap,
} from './task-card-meta';
import { extractTaskDetail } from './task-detail-guard';
import { buildTaskDetailApiPath } from './task-route.constants';

export { IDLE_TASK_CARD_ACTION_STATE, type TaskCardActionState };

const STATUS_STARTED_MSG = '업무 상태가 진행중으로 변경되었습니다.';
const STATUS_COMPLETED_MSG = '업무가 완료되었습니다.';
const INVALID_DETAIL_MSG = '업무 상세 정보를 불러오지 못했습니다.';

export interface UseTaskCardActionsOptions {
  onTaskUpdated: (updated: TaskDetail) => void;
  onAfterTaskMutated: () => Promise<void> | void;
  onTaskMissing: (missingTaskId: string) => Promise<void> | void;
}

export interface UseTaskCardActionsResult {
  cardStates: TaskCardStateMap;
  handleStatusChange: (task: TaskDetail) => Promise<void>;
  reloadTask: (taskId: string, options?: { keepActionError?: boolean }) => Promise<void>;
  clearCardState: (taskId: string) => void;
  pruneCardStates: (validIds: ReadonlySet<string>) => void;
}

export function useTaskCardActions({
  onTaskUpdated,
  onAfterTaskMutated,
  onTaskMissing,
}: UseTaskCardActionsOptions): UseTaskCardActionsResult {
  const toast = useToast();
  const [cardStates, setCardStates] = useState<TaskCardStateMap>(() => new Map());

  const cardStatesRef = useRef<TaskCardStateMap>(cardStates);
  cardStatesRef.current = cardStates;
  const updatingIdsRef = useRef<Set<string>>(new Set());
  const reloadAbortMapRef = useRef<Map<string, AbortController>>(new Map());
  const reloadSeqMapRef = useRef<Map<string, number>>(new Map());
  const callbacksRef = useRef({ onTaskUpdated, onAfterTaskMutated, onTaskMissing });
  callbacksRef.current = { onTaskUpdated, onAfterTaskMutated, onTaskMissing };

  useEffect(() => {
    const abortMap = reloadAbortMapRef.current;
    return () => {
      for (const controller of abortMap.values()) controller.abort();
      abortMap.clear();
    };
  }, []);

  const patchCard = useCallback((taskId: string, patch: Partial<TaskCardActionState>) => {
    setCardStates((prev) => withCardStateEntry(prev, taskId, patch));
  }, []);

  const clearCardState = useCallback((taskId: string) => {
    reloadAbortMapRef.current.get(taskId)?.abort();
    reloadAbortMapRef.current.delete(taskId);
    reloadSeqMapRef.current.set(taskId, (reloadSeqMapRef.current.get(taskId) ?? 0) + 1);
    setCardStates((prev) => withoutCardStateEntry(prev, taskId));
  }, []);

  const pruneCardStates = useCallback((validIds: ReadonlySet<string>) => {
    for (const [taskId, controller] of reloadAbortMapRef.current.entries()) {
      if (!validIds.has(taskId)) {
        controller.abort();
        reloadAbortMapRef.current.delete(taskId);
      }
    }
    setCardStates((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const taskId of next.keys()) {
        if (!validIds.has(taskId)) {
          next.delete(taskId);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const notifyTaskMissing = useCallback(
    async (missingTaskId: string) => {
      clearCardState(missingTaskId);
      try {
        await callbacksRef.current.onTaskMissing(missingTaskId);
      } catch {
        toast.error(TASK_MESSAGES.RELOAD_FAILED);
      }
    },
    [clearCardState, toast],
  );

  const reloadTask = useCallback(
    async (taskId: string, options?: { keepActionError?: boolean }) => {
      const keepActionError = options?.keepActionError === true;
      reloadAbortMapRef.current.get(taskId)?.abort();
      const controller = new AbortController();
      reloadAbortMapRef.current.set(taskId, controller);
      const seq = (reloadSeqMapRef.current.get(taskId) ?? 0) + 1;
      reloadSeqMapRef.current.set(taskId, seq);

      patchCard(taskId, {
        isReloading: true,
        loadError: null,
        ...(keepActionError ? {} : { actionError: null }),
      });

      const isCurrent = () => !controller.signal.aborted && reloadSeqMapRef.current.get(taskId) === seq;

      try {
        const res = await apiClient.get<unknown>(buildTaskDetailApiPath(taskId), {
          timeout: READ_TIMEOUT_MS,
          signal: controller.signal,
        });
        if (!isCurrent()) return;

        const fetched = extractTaskDetail(res.data);
        if (!fetched) {
          patchCard(taskId, { loadError: INVALID_DETAIL_MSG, isStale: true, needsRefresh: true });
          return;
        }

        callbacksRef.current.onTaskUpdated(fetched);
        setCardStates((prev) =>
          keepActionError
            ? withCardStateEntry(prev, taskId, {
                isReloading: false,
                isStale: false,
                needsRefresh: false,
                loadError: null,
              })
            : withoutCardStateEntry(prev, taskId),
        );
      } catch (err: unknown) {
        if (isCanceledError(err) || !isCurrent()) return;
        const parsed = parseApiError(err);
        if (parsed.status === 404) {
          toast.error(TASK_MESSAGES.NOT_FOUND);
          await notifyTaskMissing(taskId);
          return;
        }
        const message = parsed.status === 401 ? AUTH_ERROR_MESSAGES.SESSION_EXPIRED : parsed.message;
        patchCard(taskId, { loadError: message, isStale: true, needsRefresh: true });
      } finally {
        if (isCurrent()) {
          reloadAbortMapRef.current.delete(taskId);
          setCardStates((prev) =>
            prev.get(taskId)?.isReloading ? withCardStateEntry(prev, taskId, { isReloading: false }) : prev,
          );
        }
      }
    },
    [notifyTaskMissing, patchCard, toast],
  );

  const handleStatusChange = useCallback(
    async (task: TaskDetail) => {
      const current = cardStatesRef.current.get(task.id) ?? IDLE_TASK_CARD_ACTION_STATE;
      if (updatingIdsRef.current.has(task.id) || current.isReloading || current.needsRefresh || current.isStale) {
        return;
      }

      const nextStatus = toActionStatus(task.status);
      if (!nextStatus) return;

      const taskId = task.id;
      updatingIdsRef.current.add(taskId);
      patchCard(taskId, { isUpdating: true, actionError: null });

      try {
        const res = await apiClient.patch<{ task: TaskDetail; notification: NotificationResult }>(
          `${buildTaskDetailApiPath(taskId)}/status`,
          { status: nextStatus, version: task.version },
          { timeout: WRITE_TIMEOUT_MS },
        );

        callbacksRef.current.onTaskUpdated(res.data.task);
        setCardStates((prev) => withoutCardStateEntry(prev, taskId));

        if (res.data.notification === 'failed') {
          toast.warning(TASK_MESSAGES.NOTIFICATION_FAILED);
        } else {
          toast.success(nextStatus === 'COMPLETED' ? STATUS_COMPLETED_MSG : STATUS_STARTED_MSG);
        }

        try {
          await callbacksRef.current.onAfterTaskMutated();
        } catch {
          toast.error(TASK_MESSAGES.RELOAD_FAILED);
        }
      } catch (err: unknown) {
        const parsed = parseApiError(err);
        if (parsed.status === 404) {
          toast.error(TASK_MESSAGES.NOT_FOUND);
          await notifyTaskMissing(taskId);
          return;
        }
        if (parsed.status === 409 || parsed.status === 403) {
          const msg = parsed.status === 409 ? TASK_MESSAGES.STATUS_CONFLICT : TASK_MESSAGES.STATUS_FORBIDDEN;
          patchCard(taskId, { actionError: msg, isStale: true, needsRefresh: true });
          void reloadTask(taskId, { keepActionError: true });
          return;
        }
        const msg = parsed.status === 401 ? AUTH_ERROR_MESSAGES.SESSION_EXPIRED : TASK_MESSAGES.STATUS_UNCONFIRMED;
        patchCard(taskId, { actionError: msg, isStale: true, needsRefresh: true });
      } finally {
        updatingIdsRef.current.delete(taskId);
        setCardStates((prev) =>
          prev.get(taskId)?.isUpdating ? withCardStateEntry(prev, taskId, { isUpdating: false }) : prev,
        );
      }
    },
    [notifyTaskMissing, patchCard, reloadTask, toast],
  );

  return { cardStates, handleStatusChange, reloadTask, clearCardState, pruneCardStates };
}
