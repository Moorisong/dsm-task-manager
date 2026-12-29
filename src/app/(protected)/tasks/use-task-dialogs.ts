'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useToast } from '@/components/web/toast-provider';
import { isCanceledError, parseApiError } from '@/lib/api/api-error';
import { apiClient } from '@/lib/api/axios-client';
import { READ_TIMEOUT_MS, TASK_MESSAGES } from '@/lib/constants/ui.constants';
import type { TaskDetail } from '@/shared/task/task.types';

import type { DeleteTaskTarget } from './delete-task-dialog';
import { extractTaskDetail } from './task-detail-guard';
import { buildTaskDetailApiPath } from './task-route.constants';

const EDIT_FETCH_FAILED_MESSAGE = '업무 상세 정보를 불러오지 못했습니다.';

export interface TaskFormState {
  open: boolean;
  mode: 'create' | 'edit';
  task: TaskDetail | null;
}

const CLOSED_FORM_STATE: TaskFormState = { open: false, mode: 'create', task: null };

export interface UseTaskDialogsOptions {
  isAdmin: boolean;
  onTaskMissing: (missingTaskId: string) => Promise<void>;
}

export interface UseTaskDialogsResult {
  formState: TaskFormState;
  deleteTarget: DeleteTaskTarget | null;
  handleOpenCreate: () => void;
  handleEditTask: (task: TaskDetail) => Promise<void>;
  handleDeleteTask: (task: TaskDetail) => void;
  handleCloseForm: () => void;
  handleCloseDelete: () => void;
}

export function useTaskDialogs({ isAdmin, onTaskMissing }: UseTaskDialogsOptions): UseTaskDialogsResult {
  const { error: showErrorToast } = useToast();
  const [formState, setFormState] = useState<TaskFormState>(CLOSED_FORM_STATE);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTaskTarget | null>(null);

  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const editAbortRef = useRef<AbortController | null>(null);
  const editRequestSeqRef = useRef(0);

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

  const handleOpenCreate = useCallback(() => {
    if (!isAdmin) return;
    editAbortRef.current?.abort();
    captureTriggerFocus();
    setFormState({ open: true, mode: 'create', task: null });
  }, [captureTriggerFocus, isAdmin]);

  const handleEditTask = useCallback(
    async (task: TaskDetail) => {
      if (!isAdmin) return;
      captureTriggerFocus();
      editAbortRef.current?.abort();
      const controller = new AbortController();
      editAbortRef.current = controller;
      const seq = editRequestSeqRef.current + 1;
      editRequestSeqRef.current = seq;

      try {
        const response = await apiClient.get<unknown>(buildTaskDetailApiPath(task.id), {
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
          await onTaskMissing(task.id);
          return;
        }
        showErrorToast(parsed.message);
      }
    },
    [captureTriggerFocus, isAdmin, onTaskMissing, showErrorToast],
  );

  const handleDeleteTask = useCallback(
    (task: TaskDetail) => {
      if (!isAdmin) return;
      captureTriggerFocus();
      setDeleteTarget({ id: task.id, title: task.title, version: task.version });
    },
    [captureTriggerFocus, isAdmin],
  );

  const handleCloseForm = useCallback(() => {
    setFormState(CLOSED_FORM_STATE);
    restoreTriggerFocus();
  }, [restoreTriggerFocus]);

  const handleCloseDelete = useCallback(() => {
    setDeleteTarget(null);
    restoreTriggerFocus();
  }, [restoreTriggerFocus]);

  return {
    formState,
    deleteTarget,
    handleOpenCreate,
    handleEditTask,
    handleDeleteTask,
    handleCloseForm,
    handleCloseDelete,
  };
}

