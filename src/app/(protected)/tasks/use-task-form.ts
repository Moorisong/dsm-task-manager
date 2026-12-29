'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';

import { useToast } from '@/components/web/toast-provider';
import { isCanceledError, parseApiError } from '@/lib/api/api-error';
import { apiClient } from '@/lib/api/axios-client';
import { API_ERROR_MESSAGES, AUTH_ERROR_MESSAGES, READ_TIMEOUT_MS, TASK_MESSAGES } from '@/lib/constants/ui.constants';
import type { TaskDetail } from '@/shared/task/task.types';

import {
  EMPTY_TASK_FORM,
  INITIAL_TASK_SUBMIT,
  submitTaskRequest,
  validateTaskForm,
  type TaskFormSubmitState,
  type TaskFormValues,
} from './task-form-helpers';
import { buildTaskDetailApiPath } from './task-route.constants';

export interface UseTaskFormOptions {
  open: boolean;
  mode: 'create' | 'edit';
  initialTask: TaskDetail | null;
  onClose: () => void;
  onSaved: (saved: TaskDetail, reassigned?: { from: string; to: string }) => Promise<void> | void;
  onTaskMissing?: () => Promise<void> | void;
}

export interface UseTaskFormResult {
  form: TaskFormValues;
  ui: TaskFormSubmitState;
  setField: <K extends keyof TaskFormValues>(key: K, value: TaskFormValues[K]) => void;
  fetchLatest: (taskId: string, fallbackMessage: string) => Promise<void>;
  handleSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  handleApplyLatest: (latestVersion: number) => void;
  handleDialogOpenChange: (nextOpen: boolean) => void;
  blockCloseWhileSubmitting: (event: Event) => void;
}

export function useTaskForm({
  open,
  mode,
  initialTask,
  onClose,
  onSaved,
  onTaskMissing,
}: UseTaskFormOptions): UseTaskFormResult {
  const toast = useToast();
  const [form, setForm] = useState<TaskFormValues>(EMPTY_TASK_FORM);
  const [ui, setUi] = useState<TaskFormSubmitState>(INITIAL_TASK_SUBMIT);
  const wasOpenRef = useRef(false);
  const submittingRef = useRef(false);
  const requestIdRef = useRef('');
  const latestAbortRef = useRef<AbortController | null>(null);

  const patchUi = (next: Partial<TaskFormSubmitState>) => setUi((prev) => ({ ...prev, ...next }));
  const setField = <K extends keyof TaskFormValues>(key: K, value: TaskFormValues[K]) => {
    const nextForm = { ...form, [key]: value };
    setForm(nextForm);
    if (key !== 'version' && ui.fieldErrors[key]?.length) {
      const validation = validateTaskForm(mode, nextForm, requestIdRef.current, initialTask);
      const nextFieldError = validation.ok ? undefined : validation.fieldErrors[key];
      setUi((prev) => {
        const nextErrors = { ...prev.fieldErrors };
        if (nextFieldError && nextFieldError.length > 0) {
          nextErrors[key] = nextFieldError;
        } else {
          delete nextErrors[key];
        }
        const clearSubmitError =
          Object.keys(nextErrors).length === 0 && prev.submitError === API_ERROR_MESSAGES.VALIDATION;
        return {
          ...prev,
          fieldErrors: nextErrors,
          ...(clearSubmitError ? { submitError: null } : {}),
        };
      });
    }
  };

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true;
      submittingRef.current = false;
      setUi(INITIAL_TASK_SUBMIT);
      if (mode === 'edit' && initialTask) {
        setForm({
          title: initialTask.title,
          assigneeId: initialTask.assigneeId,
          dueDate: initialTask.dueDate,
          memo: initialTask.memo ?? '',
          version: initialTask.version,
        });
      } else {
        setForm(EMPTY_TASK_FORM);
        requestIdRef.current = crypto.randomUUID();
      }
    } else if (!open && wasOpenRef.current) {
      wasOpenRef.current = false;
      latestAbortRef.current?.abort();
      latestAbortRef.current = null;
    }
  }, [open, mode, initialTask]);

  useEffect(() => () => latestAbortRef.current?.abort(), []);

  const fetchLatest = async (taskId: string, fallbackMessage: string) => {
    latestAbortRef.current?.abort();
    const controller = new AbortController();
    latestAbortRef.current = controller;
    patchUi({ isCheckingLatest: true });
    try {
      const res = await apiClient.get<{ task: TaskDetail }>(buildTaskDetailApiPath(taskId), {
        timeout: READ_TIMEOUT_MS,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        patchUi({ conflictLatest: res.data.task, submitError: null, pendingRetryCheck: false });
      }
    } catch (err: unknown) {
      if (controller.signal.aborted || isCanceledError(err)) return;
      const parsed = parseApiError(err);
      if (parsed.status === 404) {
        toast.error(TASK_MESSAGES.NOT_FOUND);
        if (onTaskMissing) await onTaskMissing();
        onClose();
        return;
      }
      const msg =
        parsed.status === 401
          ? AUTH_ERROR_MESSAGES.SESSION_EXPIRED
          : parsed.status === 403
            ? parsed.message || AUTH_ERROR_MESSAGES.FORBIDDEN
            : `${fallbackMessage} 최신 상태를 다시 확인해 주세요.`;
      patchUi({ submitError: msg, requiresLatestCheck: true, pendingRetryCheck: true });
    } finally {
      if (!controller.signal.aborted) patchUi({ isCheckingLatest: false });
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      submittingRef.current ||
      ui.isSubmitting ||
      ui.isCheckingLatest ||
      (mode === 'edit' && (!initialTask || ui.requiresLatestCheck))
    ) {
      return;
    }

    const validation = validateTaskForm(mode, form, requestIdRef.current, initialTask);
    if (!validation.ok) {
      patchUi({ fieldErrors: validation.fieldErrors, submitError: validation.submitError });
      return;
    }

    submittingRef.current = true;
    patchUi({ isSubmitting: true, fieldErrors: {}, submitError: null, pendingRetryCheck: false, readyNotice: null });
    try {
      const { saved, reassigned, message } = await submitTaskRequest(mode, validation.data, initialTask);
      toast.success(message);
      try {
        await onSaved(saved, reassigned);
      } catch {
        toast.error(TASK_MESSAGES.RELOAD_FAILED);
      }
      onClose();
    } catch (err: unknown) {
      const parsed = parseApiError(err);
      if (parsed.status === 400) {
        patchUi({ fieldErrors: parsed.fieldErrors ?? {}, submitError: parsed.message });
      } else if (parsed.status === 401) {
        patchUi({ submitError: AUTH_ERROR_MESSAGES.SESSION_EXPIRED });
      } else if (parsed.status === 403) {
        const lock = mode === 'edit' ? { requiresLatestCheck: true, pendingRetryCheck: true } : {};
        patchUi({ submitError: parsed.message || AUTH_ERROR_MESSAGES.FORBIDDEN, ...lock });
      } else if (parsed.status === 404) {
        toast.error(TASK_MESSAGES.NOT_FOUND);
        if (onTaskMissing) await onTaskMissing();
        onClose();
      } else if (parsed.status === 409) {
        if (mode === 'edit' && initialTask) {
          patchUi({ requiresLatestCheck: true });
          await fetchLatest(initialTask.id, API_ERROR_MESSAGES.CONFLICT);
        } else patchUi({ submitError: TASK_MESSAGES.CREATE_CONFLICT });
      } else if (mode === 'edit') {
        patchUi({ requiresLatestCheck: true, pendingRetryCheck: true, submitError: TASK_MESSAGES.EDIT_UNCONFIRMED });
      } else {
        patchUi({ pendingRetryCheck: true, submitError: `${parsed.message} 동일 요청으로 재시도 가능.` });
      }
    } finally {
      submittingRef.current = false;
      patchUi({ isSubmitting: false });
    }
  };

  const handleApplyLatest = (latestVersion: number) => {
    setField('version', latestVersion);
    patchUi({
      conflictLatest: null,
      submitError: null,
      pendingRetryCheck: false,
      requiresLatestCheck: false,
      readyNotice: `최신 버전(v${latestVersion}) 기준으로 다시 제출할 준비가 되었습니다.`,
    });
  };

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && !submittingRef.current && !ui.isSubmitting) {
      onClose();
    }
  };

  const blockCloseWhileSubmitting = (event: Event) => {
    if (submittingRef.current || ui.isSubmitting) {
      event.preventDefault();
    }
  };

  return {
    form,
    ui,
    setField,
    fetchLatest,
    handleSubmit,
    handleApplyLatest,
    handleDialogOpenChange,
    blockCloseWhileSubmitting,
  };
}
