import type { ZodIssue } from 'zod';

import type { ApiFieldErrors } from '@/lib/api/api-error';
import type { TaskDetail } from '@/shared/task/task.types';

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

export const EMPTY_TASK_FORM: TaskFormValues = {
  title: '',
  assigneeId: '',
  dueDate: '',
  memo: '',
  version: 0,
};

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

export const TASK_FORM_SELECT_CLASS =
  'flex h-9 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 shadow-xs ' +
  'transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ' +
  'focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500';

export const CREATE_TASK_DESC = '새 업무 정보를 입력해 주세요.';
export const EDIT_TASK_DESC = '업무 정보를 수정합니다. 상태와 시각은 변경되지 않습니다.';

export function mapZodIssues(issues: ZodIssue[]): ApiFieldErrors {
  const errors: ApiFieldErrors = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? 'form');
    errors[key] = [...(errors[key] ?? []), issue.message];
  }
  return errors;
}

