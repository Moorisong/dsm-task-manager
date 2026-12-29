'use client';

import { AlertTriangle, RefreshCw } from 'lucide-react';

import { Button } from '@/components/web/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/web/ui/dialog';
import { API_ERROR_MESSAGES } from '@/lib/constants/ui.constants';
import type { TaskDetail } from '@/shared/task/task.types';
import { getTodayKstDateOnly, isPastDueDate } from '@/shared/time/date-only';
import type { UserSummary } from '@/shared/user/user.types';

import { TaskConflictPanel } from './task-conflict-panel';
import { TaskFormFields } from './task-form-fields';
import { CREATE_TASK_DESC, EDIT_TASK_DESC, OVERDUE_DUE_DATE_HINT } from './task-form-helpers';
import { useTaskForm } from './use-task-form';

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
  const {
    form,
    ui,
    setField,
    fetchLatest,
    handleSubmit,
    handleApplyLatest,
    handleDialogOpenChange,
    blockCloseWhileSubmitting,
  } = useTaskForm({
    open,
    mode,
    initialTask,
    onClose,
    onSaved,
    onTaskMissing,
  });

  const selectedName = users.find((user) => user.id === form.assigneeId)?.displayName ?? '';
  const todayKst = getTodayKstDateOnly();
  const isOverdueEdit = mode === 'edit' && initialTask !== null && isPastDueDate(initialTask.dueDate, todayKst);
  const { fieldErrors, isSubmitting, isCheckingLatest, conflictLatest, submitError } = ui;
  const submitDisabled =
    isSubmitting || isCheckingLatest || Boolean(conflictLatest) || (mode === 'edit' && ui.requiresLatestCheck);

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        className="max-w-xl"
        onEscapeKeyDown={blockCloseWhileSubmitting}
        onInteractOutside={blockCloseWhileSubmitting}
      >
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
            minDueDate={isOverdueEdit ? undefined : todayKst}
            overdueDueDateHint={isOverdueEdit ? OVERDUE_DUE_DATE_HINT : null}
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
              {ui.pendingRetryCheck && mode === 'edit' && initialTask && (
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
