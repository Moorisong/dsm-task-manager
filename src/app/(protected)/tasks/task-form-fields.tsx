'use client';

import { Input } from '@/components/web/ui/input';
import { Label } from '@/components/web/ui/label';
import { Select } from '@/components/web/ui/select';
import { Textarea } from '@/components/web/ui/textarea';
import type { ApiFieldErrors } from '@/lib/api/api-error';
import { cn } from '@/lib/utils';
import { MEMO_MAX_LENGTH, TITLE_MAX_LENGTH } from '@/shared/task/task.schemas';
import type { TaskDetail } from '@/shared/task/task.types';
import type { UserSummary } from '@/shared/user/user.types';

import type { TaskFormValues } from './task-form-helpers';

export interface TaskFormFieldsProps {
  mode: 'create' | 'edit';
  initialTask: TaskDetail | null;
  users: UserSummary[];
  form: TaskFormValues;
  fieldErrors: ApiFieldErrors;
  isSubmitting: boolean;
  selectedName: string;
  minDueDate?: string;
  overdueDueDateHint?: string | null;
  onFieldChange: <K extends keyof TaskFormValues>(key: K, value: TaskFormValues[K]) => void;
}

export function TaskFormFields({
  mode,
  initialTask,
  users,
  form,
  fieldErrors,
  isSubmitting,
  selectedName,
  minDueDate,
  overdueDueDateHint,
  onFieldChange,
}: TaskFormFieldsProps) {
  const titleError = fieldErrors.title?.[0];
  const assigneeError = fieldErrors.assigneeId?.[0];
  const dueDateError = fieldErrors.dueDate?.[0];
  const memoError = fieldErrors.memo?.[0];
  const showReassign =
    mode === 'edit' && initialTask !== null && form.assigneeId.length > 0 && form.assigneeId !== initialTask.assigneeId;

  return (
    <>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="task-title">업무명 *</Label>
          <span className="text-xs leading-5 text-slate-500">
            {form.title.length} / {TITLE_MAX_LENGTH}자
          </span>
        </div>
        <Input
          id="task-title"
          value={form.title}
          disabled={isSubmitting}
          aria-invalid={Boolean(titleError)}
          className={cn(titleError && 'border-red-400')}
          onChange={(event) => onFieldChange('title', event.target.value)}
        />
        {titleError && <p className="text-xs text-red-600">{titleError}</p>}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="task-assignee">담당자 *</Label>
          <Select
            id="task-assignee"
            value={form.assigneeId}
            disabled={isSubmitting}
            aria-invalid={Boolean(assigneeError)}
            className={cn(assigneeError && 'border-red-400')}
            onChange={(event) => onFieldChange('assigneeId', event.target.value)}
          >
            <option value="">담당자를 선택해 주세요</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.displayName}
              </option>
            ))}
          </Select>
          {assigneeError && <p className="text-xs text-red-600">{assigneeError}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="task-due-date">마감일 *</Label>
          <Input
            id="task-due-date"
            type="date"
            min={minDueDate}
            value={form.dueDate}
            disabled={isSubmitting}
            aria-invalid={Boolean(dueDateError)}
            className={cn(dueDateError && 'border-red-400')}
            onChange={(event) => onFieldChange('dueDate', event.target.value)}
          />
          {dueDateError && <p className="text-xs text-red-600">{dueDateError}</p>}
          {!dueDateError && overdueDueDateHint && <p className="text-xs text-slate-600">{overdueDueDateHint}</p>}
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
          <span className="text-xs leading-5 text-slate-500">
            {form.memo.length} / {MEMO_MAX_LENGTH}자
          </span>
        </div>
        <Textarea
          id="task-memo"
          value={form.memo}
          disabled={isSubmitting}
          aria-invalid={Boolean(memoError)}
          className={cn(memoError && 'border-red-400')}
          onChange={(event) => onFieldChange('memo', event.target.value)}
        />
        {memoError && <p className="text-xs text-red-600">{memoError}</p>}
      </div>
    </>
  );
}
