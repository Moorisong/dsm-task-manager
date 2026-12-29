'use client';

import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ZodIssue } from 'zod';

import { useToast } from '@/components/web/toast-provider';
import { Button } from '@/components/web/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/web/ui/dialog';
import { Input } from '@/components/web/ui/input';
import { Label } from '@/components/web/ui/label';
import { Textarea } from '@/components/web/ui/textarea';
import { isCanceledError, parseApiError, type ApiFieldErrors } from '@/lib/api/api-error';
import { apiClient } from '@/lib/api/axios-client';
import {
  API_ERROR_MESSAGES, AUTH_ERROR_MESSAGES, READ_TIMEOUT_MS, TASK_MESSAGES, WRITE_TIMEOUT_MS,
} from '@/lib/constants/ui.constants';
import { cn } from '@/lib/utils';
import { createTaskSchema, MEMO_MAX_LENGTH, TITLE_MAX_LENGTH, updateTaskSchema } from '@/shared/task/task.schemas';
import type { TaskDetail } from '@/shared/task/task.types';
import type { UserSummary } from '@/shared/user/user.types';

import { TaskConflictPanel } from './task-conflict-panel';

export interface TaskFormDialogProps {
  open: boolean; mode: 'create' | 'edit'; initialTask: TaskDetail | null; users: UserSummary[]; onClose: () => void;
  onSaved: (saved: TaskDetail, reassigned?: { from: string; to: string }) => Promise<void> | void;
  onTaskMissing?: () => Promise<void> | void;
}

interface FormValues {
  title: string; assigneeId: string; dueDate: string; memo: string; version: number;
}
interface SubmitState {
  fieldErrors: ApiFieldErrors; submitError: string | null; isSubmitting: boolean;
  isCheckingLatest: boolean; conflictLatest: TaskDetail | null; pendingRetryCheck: boolean; readyNotice: string | null;
}
const EMPTY_FORM: FormValues = { title: '', assigneeId: '', dueDate: '', memo: '', version: 0 };
const INITIAL_SUBMIT: SubmitState = {
  fieldErrors: {}, submitError: null, isSubmitting: false, isCheckingLatest: false,
  conflictLatest: null, pendingRetryCheck: false, readyNotice: null,
};
const SELECT_CLASS =
  'flex h-9 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 shadow-xs ' +
  'transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ' +
  'focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500';
const CREATE_DESC = '새 업무 정보를 입력해 주세요.';
const EDIT_DESC = '업무 정보를 수정합니다. 상태와 시각은 변경되지 않습니다.';

function mapZodIssues(issues: ZodIssue[]): ApiFieldErrors {
  const errors: ApiFieldErrors = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? 'form');
    errors[key] = [...(errors[key] ?? []), issue.message];
  }
  return errors;
}

export function TaskFormDialog({
  open, mode, initialTask, users, onClose, onSaved, onTaskMissing,
}: TaskFormDialogProps) {
  const toast = useToast();
  const [form, setForm] = useState<FormValues>(EMPTY_FORM);
  const [ui, setUi] = useState<SubmitState>(INITIAL_SUBMIT);
  const wasOpenRef = useRef(false);
  const submittingRef = useRef(false);
  const requestIdRef = useRef('');
  const latestAbortRef = useRef<AbortController | null>(null);

  const patchUi = (next: Partial<SubmitState>) => setUi((prev) => ({ ...prev, ...next }));
  const setField = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true;
      submittingRef.current = false;
      setUi(INITIAL_SUBMIT);
      if (mode === 'edit' && initialTask) {
        setForm({
          title: initialTask.title, assigneeId: initialTask.assigneeId,
          dueDate: initialTask.dueDate, memo: initialTask.memo ?? '', version: initialTask.version,
        });
      } else {
        setForm(EMPTY_FORM);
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
      if (!controller.signal.aborted) patchUi({ conflictLatest: res.data.task, submitError: null });
    } catch (err: unknown) {
      if (controller.signal.aborted || isCanceledError(err)) return;
      if (parseApiError(err).status === 404) {
        toast.error(TASK_MESSAGES.NOT_FOUND);
        onClose();
        return;
      }
      patchUi({ submitError: fallbackMessage });
    } finally {
      if (!controller.signal.aborted) patchUi({ isCheckingLatest: false });
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || ui.isSubmitting || (mode === 'edit' && !initialTask)) return;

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
      const res =
        mode === 'create'
          ? await apiClient.post<{ task: TaskDetail }>('/api/tasks', validation.data, { timeout: WRITE_TIMEOUT_MS })
          : await apiClient.patch<{ task: TaskDetail }>(`/api/tasks/${initialTask!.id}`, validation.data, {
              timeout: WRITE_TIMEOUT_MS,
            });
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
        patchUi({ submitError: parsed.message || AUTH_ERROR_MESSAGES.FORBIDDEN });
      } else if (parsed.status === 404) {
        toast.error(TASK_MESSAGES.NOT_FOUND);
        if (onTaskMissing) await onTaskMissing();
        onClose();
      } else if (parsed.status === 409) {
        if (mode === 'edit' && initialTask) await fetchLatest(initialTask.id, API_ERROR_MESSAGES.CONFLICT);
        else patchUi({ submitError: TASK_MESSAGES.CREATE_CONFLICT });
      } else {
        const msg = mode === 'create' ? `${parsed.message} 동일 요청으로 재시도 가능.` : TASK_MESSAGES.EDIT_UNCONFIRMED;
        patchUi({ pendingRetryCheck: true, submitError: msg });
      }
    } finally {
      submittingRef.current = false;
      patchUi({ isSubmitting: false });
    }
  };

  const handleApplyLatest = (latestVersion: number) => {
    setField('version', latestVersion);
    patchUi({
      conflictLatest: null, submitError: null, pendingRetryCheck: false,
      readyNotice: `최신 버전(v${latestVersion}) 기준으로 다시 제출할 준비가 되었습니다.`,
    });
  };

  const blockClose = (event: Event) => {
    if (submittingRef.current || ui.isSubmitting) event.preventDefault();
  };

  const selectedName = users.find((user) => user.id === form.assigneeId)?.displayName ?? '';
  const showReassign =
    mode === 'edit' && initialTask !== null && form.assigneeId.length > 0 && form.assigneeId !== initialTask.assigneeId;
  const { fieldErrors, isSubmitting, isCheckingLatest, conflictLatest, submitError, pendingRetryCheck } = ui;
  const titleError = fieldErrors.title?.[0];
  const assigneeError = fieldErrors.assigneeId?.[0];
  const dueDateError = fieldErrors.dueDate?.[0];
  const memoError = fieldErrors.memo?.[0];

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !submittingRef.current && !isSubmitting && onClose()}>
      <DialogContent className="max-w-xl" onEscapeKeyDown={blockClose} onInteractOutside={blockClose}>
        <DialogHeader>
          <DialogTitle>{mode === 'create' ? '업무 등록' : '업무 수정'}</DialogTitle>
          <DialogDescription>{mode === 'create' ? CREATE_DESC : EDIT_DESC}</DialogDescription>
        </DialogHeader>
        <form noValidate className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="task-title">업무명 *</Label>
              <span className="text-xs text-slate-500">{form.title.length} / {TITLE_MAX_LENGTH}자</span>
            </div>
            <Input id="task-title" value={form.title} disabled={isSubmitting} aria-invalid={Boolean(titleError)}
              onChange={(event) => setField('title', event.target.value)} />
            {titleError && <p className="text-xs text-red-600">{titleError}</p>}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="task-assignee">담당자 *</Label>
              <select id="task-assignee" value={form.assigneeId} disabled={isSubmitting}
                aria-invalid={Boolean(assigneeError)} className={cn(SELECT_CLASS, assigneeError && 'border-red-400')}
                onChange={(event) => setField('assigneeId', event.target.value)}>
                <option value="">담당자를 선택해 주세요</option>
                {users.map((user) => <option key={user.id} value={user.id}>{user.displayName}</option>)}
              </select>
              {assigneeError && <p className="text-xs text-red-600">{assigneeError}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="task-due-date">마감일 *</Label>
              <Input id="task-due-date" type="date" value={form.dueDate} disabled={isSubmitting}
                aria-invalid={Boolean(dueDateError)} onChange={(event) => setField('dueDate', event.target.value)} />
              {dueDateError && <p className="text-xs text-red-600">{dueDateError}</p>}
            </div>
          </div>
          {showReassign && initialTask && (
            <p className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
              담당자가 변경됩니다: {initialTask.assigneeName} → {selectedName || form.assigneeId}
            </p>
          )}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="task-memo">메모</Label>
              <span className="text-xs text-slate-500">{form.memo.length} / {MEMO_MAX_LENGTH}자</span>
            </div>
            <Textarea id="task-memo" value={form.memo} disabled={isSubmitting} aria-invalid={Boolean(memoError)}
              onChange={(event) => setField('memo', event.target.value)} />
            {memoError && <p className="text-xs text-red-600">{memoError}</p>}
          </div>
          {ui.readyNotice && (
            <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
              {ui.readyNotice}
            </p>
          )}
          {conflictLatest && (
            <TaskConflictPanel
              latest={conflictLatest} disabled={isSubmitting || isCheckingLatest}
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
                <Button type="button" variant="outline" size="sm" disabled={isCheckingLatest || isSubmitting}
                  onClick={() => void fetchLatest(initialTask.id, API_ERROR_MESSAGES.NETWORK)}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  최신 상태 확인
                </Button>
              )}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>취소</Button>
            <Button type="submit" disabled={isSubmitting || isCheckingLatest || Boolean(conflictLatest)}>
              {isSubmitting ? '저장 중...' : mode === 'create' ? '등록' : '저장'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
