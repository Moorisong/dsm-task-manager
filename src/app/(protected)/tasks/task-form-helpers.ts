import type { ZodIssue } from 'zod';

import type { ApiFieldErrors } from '@/lib/api/api-error';
import { apiClient } from '@/lib/api/axios-client';
import { API_ERROR_MESSAGES, TASK_MESSAGES, WRITE_TIMEOUT_MS } from '@/lib/constants/ui.constants';
import {
  createTaskSchema,
  PAST_DUE_DATE_MESSAGE,
  updateTaskSchema,
  type CreateTaskInput,
  type UpdateTaskInput,
} from '@/shared/task/task.schemas';
import type { TaskDetail } from '@/shared/task/task.types';
import { getTodayKstDateOnly, isDueDateAllowedForCreate, isDueDateAllowedForUpdate } from '@/shared/time/date-only';

export interface TaskFormValues {
  title: string;
  assigneeId: string;
  dueDate: string;
  memo: string;
  version: number;
}

export interface TaskFormSubmitState {
  fieldErrors: ApiFieldErrors;
  submitError: string | null;
  isSubmitting: boolean;
  isCheckingLatest: boolean;
  conflictLatest: TaskDetail | null;
  pendingRetryCheck: boolean;
  requiresLatestCheck: boolean;
  readyNotice: string | null;
}

export const EMPTY_TASK_FORM: TaskFormValues = { title: '', assigneeId: '', dueDate: '', memo: '', version: 0 };

export const INITIAL_TASK_SUBMIT: TaskFormSubmitState = {
  fieldErrors: {},
  submitError: null,
  isSubmitting: false,
  isCheckingLatest: false,
  conflictLatest: null,
  pendingRetryCheck: false,
  requiresLatestCheck: false,
  readyNotice: null,
};

export const CREATE_TASK_DESC = '새 업무 정보를 입력해 주세요.';
export const EDIT_TASK_DESC = '업무 정보를 수정합니다. 상태와 시각은 변경되지 않습니다.';
export const OVERDUE_DUE_DATE_HINT =
  '기존 마감일이 지났습니다. 기존 날짜 유지 또는 오늘 이후 날짜로만 변경 가능합니다.';

export const REQUIRED_FIELD_MESSAGES = {
  title: '업무명을 입력해 주세요.',
  assigneeId: '담당자를 선택해 주세요.',
  dueDate: '마감일을 선택해 주세요.',
} as const;

export function mapZodIssues(issues: ZodIssue[]): ApiFieldErrors {
  const errors: ApiFieldErrors = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? 'form');
    errors[key] = [...(errors[key] ?? []), issue.message];
  }
  return errors;
}

function applyRequiredFieldMessages(form: TaskFormValues, errors: ApiFieldErrors): ApiFieldErrors {
  const next: ApiFieldErrors = { ...errors };
  if (form.title.trim().length === 0) {
    next.title = [REQUIRED_FIELD_MESSAGES.title];
  }
  if (form.assigneeId.trim().length === 0) {
    next.assigneeId = [REQUIRED_FIELD_MESSAGES.assigneeId];
  }
  if (form.dueDate.trim().length === 0) {
    next.dueDate = [REQUIRED_FIELD_MESSAGES.dueDate];
  }
  return next;
}

export type TaskFormValidationResult =
  | { ok: true; data: CreateTaskInput | UpdateTaskInput }
  | { ok: false; fieldErrors: ApiFieldErrors; submitError: string };

export function validateTaskForm(
  mode: 'create' | 'edit',
  form: TaskFormValues,
  requestId: string,
  initialTask: TaskDetail | null,
  todayKst: string = getTodayKstDateOnly(),
): TaskFormValidationResult {
  const payload = { title: form.title, assigneeId: form.assigneeId, dueDate: form.dueDate, memo: form.memo };
  const validation =
    mode === 'create'
      ? createTaskSchema.safeParse({ ...payload, requestId })
      : updateTaskSchema.safeParse({ ...payload, version: form.version });
  if (!validation.success) {
    return {
      ok: false,
      fieldErrors: applyRequiredFieldMessages(form, mapZodIssues(validation.error.issues)),
      submitError: API_ERROR_MESSAGES.VALIDATION,
    };
  }

  const isDueDateOk =
    mode === 'create'
      ? isDueDateAllowedForCreate(validation.data.dueDate, todayKst)
      : isDueDateAllowedForUpdate(validation.data.dueDate, initialTask!.dueDate, todayKst);
  if (!isDueDateOk) {
    return {
      ok: false,
      fieldErrors: { dueDate: [PAST_DUE_DATE_MESSAGE] },
      submitError: API_ERROR_MESSAGES.VALIDATION,
    };
  }

  return { ok: true, data: validation.data };
}

export async function submitTaskRequest(
  mode: 'create' | 'edit',
  data: CreateTaskInput | UpdateTaskInput,
  initialTask: TaskDetail | null,
): Promise<{ saved: TaskDetail; reassigned?: { from: string; to: string }; message: string }> {
  const opt = { timeout: WRITE_TIMEOUT_MS };
  const res =
    mode === 'create'
      ? await apiClient.post<{ task: TaskDetail }>('/api/tasks', data, opt)
      : await apiClient.patch<{ task: TaskDetail }>(`/api/tasks/${initialTask!.id}`, data, opt);
  const saved = res.data.task;
  const reassigned =
    mode === 'edit' && initialTask && saved.assigneeId !== initialTask.assigneeId
      ? { from: initialTask.assigneeName, to: saved.assigneeName }
      : undefined;
  const message = reassigned
    ? `담당자가 ${reassigned.from}에서 ${reassigned.to}(으)로 변경되었습니다.`
    : mode === 'create'
      ? TASK_MESSAGES.CREATE_SUCCESS
      : TASK_MESSAGES.UPDATE_SUCCESS;
  return { saved, reassigned, message };
}
