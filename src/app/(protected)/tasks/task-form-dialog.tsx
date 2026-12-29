'use client';

import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { useToast } from '@/components/web/toast-provider';
import { Button } from '@/components/web/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/web/ui/dialog';
import { isCanceledError, parseApiError } from '@/lib/api/api-error';
import { apiClient } from '@/lib/api/axios-client';
import {
  API_ERROR_MESSAGES,
  AUTH_ERROR_MESSAGES,
  READ_TIMEOUT_MS,
  TASK_MESSAGES,
  WRITE_TIMEOUT_MS,
} from '@/lib/constants/ui.constants';
import { createTaskSchema, updateTaskSchema } from '@/shared/task/task.schemas';
import type { TaskDetail } from '@/shared/task/task.types';
import type { UserSummary } from '@/shared/user/user.types';

import { TaskConflictPanel } from './task-conflict-panel';
import { TaskFormFields } from './task-form-fields';
import {
  CREATE_TASK_DESC,
  EDIT_TASK_DESC,
  EMPTY_TASK_FORM,
  INITIAL_TASK_SUBMIT,
  mapZodIssues,
  type TaskFormSubmitState,
  type TaskFormValues,
} from './task-form-helpers';

export interface TaskFormDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialTask: TaskDetail | null;
  users: UserSummary[];
  onClose: () => void;
  onSaved: (saved: TaskDetail, reassigned?: { from: string; to: string }) => Promise<void> | void;
  onTaskMissing?: () => Promise<void> | void;
}

export function TaskFormDialog({
  open,
  mode,
  initialTask,
  users,
  onClose,
  onSaved,
  onTaskMissing,
}: TaskFormDialogProps) {
  const toast = useToast();
  const [form, setForm] = useState<TaskFormValues>(EMPTY_TASK_FORM);
  const [ui, setUi] = useState<TaskFormSubmitState>(INITIAL_TASK_SUBMIT);
  const wasOpenRef = useRef(false);
  const submittingRef = useRef(false);
  const requestIdRef = useRef('');
  const latestAbortRef = useRef<AbortController | null>(null);

  const patchUi = (next: Partial<TaskFormSubmitState>) => setUi((prev) => ({ ...prev, ...next }));
  const setField = <K extends keyof TaskFormValues>(key: K, value: TaskFormValues[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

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
      const res = await apiClient.get<{ task: TaskDetail }>(`/api/tasks/${taskId}`, {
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

    const payload = { title: form.title, assigneeId: form.assigneeId, dueDate: form.dueDate, memo: form.memo };
    const validation =
      mode === 'create'
        ? createTaskSchema.safeParse({ ...payload, requestId: requestIdRef.current })
        : updateTaskSchema.safeParse({ ...payload, version: form.version });
    if (!validation.success) {
      patchUi({ fieldErrors: mapZodIssues(validation.error.issues), submitError: API_ERROR_MESSAGES.VALIDATION });
      return;
    }

    submittingRef.current = true;
    patchUi({ isSubmitting: true, fieldErrors: {}, submitError: null, pendingRetryCheck: false, readyNotice: null });
    try {
      const opt = { timeout: WRITE_TIMEOUT_MS };
      const res =
        mode === 'create'
          ? await apiClient.post<{ task: TaskDetail }>('/api/tasks', validation.data, opt)
          : await apiClient.patch<{ task: TaskDetail }>(`/api/tasks/${initialTask!.id}`, validation.data, opt);
      const saved = res.data.task;
      const reassigned =
        mode === 'edit' && initialTask && saved.assigneeId !== initialTask.assigneeId
          ? { from: initialTask.assigneeName, to: saved.assigneeName }
          : undefined;
      const okMsg = reassigned
        ? `담당자가 ${reassigned.from}에서 ${reassigned.to}(으)로 변경되었습니다.`
        : mode === 'create'
          ? TASK_MESSAGES.CREATE_SUCCESS
          : TASK_MESSAGES.UPDATE_SUCCESS;
      toast.success(okMsg);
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
        const msg = parsed.message || AUTH_ERROR_MESSAGES.FORBIDDEN;
        const lock = mode === 'edit' ? { requiresLatestCheck: true, pendingRetryCheck: true } : {};
        patchUi({ submitError: msg, ...lock });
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

  const blockClose = (event: Event) => {
    if (submittingRef.current || ui.isSubmitting) event.preventDefault();
  };

  const selectedName = users.find((user) => user.id === form.assigneeId)?.displayName ?? '';
  const {
    fieldErrors,
    isSubmitting,
    isCheckingLatest,
    conflictLatest,
    submitError,
    pendingRetryCheck,
    requiresLatestCheck,
  } = ui;
  const submitDisabled =
    isSubmitting || isCheckingLatest || Boolean(conflictLatest) || (mode === 'edit' && requiresLatestCheck);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !submittingRef.current && !isSubmitting && onClose()}>
      <DialogContent className="max-w-xl" onEscapeKeyDown={blockClose} onInteractOutside={blockClose}>
        <DialogHeader>
          <DialogTitle>{mode === 'create' ? '업무 등록' : '업무 수정'}</DialogTitle>
          <DialogDescription>{mode === 'create' ? CREATE_TASK_DESC : EDIT_TASK_DESC}</DialogDescription>
        </DialogHeader>
        <form noValidate className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
          <TaskFormFields
            mode={mode}
            initialTask={initialTask}
            users={users}
            form={form}
            fieldErrors={fieldErrors}
            isSubmitting={isSubmitting}
            selectedName={selectedName}
            onFieldChange={setField}
          />
          {ui.readyNotice && (
            <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
              {ui.readyNotice}
            </p>
          )}
          {conflictLatest && (
            <TaskConflictPanel
              latest={conflictLatest}
              disabled={isSubmitting || isCheckingLatest}
              currentInput={{ title: form.title, assigneeName: selectedName, dueDate: form.dueDate, memo: form.memo }}
              onApplyLatestVersion={handleApplyLatest}
            />
          )}
          {submitError && (
            <div className="space-y-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p className="flex-1">{submitError}</p>
              </div>
              {pendingRetryCheck && mode === 'edit' && initialTask && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isCheckingLatest || isSubmitting}
                  onClick={() => void fetchLatest(initialTask.id, API_ERROR_MESSAGES.NETWORK)}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  최신 상태 확인
                </Button>
              )}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>
              취소
            </Button>
            <Button type="submit" disabled={submitDisabled}>
              {isSubmitting ? '저장 중...' : mode === 'create' ? '등록' : '저장'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
