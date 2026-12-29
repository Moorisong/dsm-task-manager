import type { UiTaskActionStatus } from '@/lib/constants/ui.constants';
import { getNextStatus } from '@/shared/task/task-status';
import type { TaskDetail } from '@/shared/task/task.types';
import { getTodayKstDateOnly, isPastDueDate } from '@/shared/time/date-only';

export interface TaskCardActionState {
  isUpdating: boolean;
  isReloading: boolean;
  isStale: boolean;
  needsRefresh: boolean;
  loadError: string | null;
  actionError: string | null;
}

export const IDLE_TASK_CARD_ACTION_STATE: TaskCardActionState = {
  isUpdating: false,
  isReloading: false,
  isStale: false,
  needsRefresh: false,
  loadError: null,
  actionError: null,
};

export type TaskCardStateMap = ReadonlyMap<string, TaskCardActionState>;

export function withCardStateEntry(
  prev: TaskCardStateMap,
  taskId: string,
  patch: Partial<TaskCardActionState>,
): TaskCardStateMap {
  const copy = new Map(prev);
  copy.set(taskId, { ...(prev.get(taskId) ?? IDLE_TASK_CARD_ACTION_STATE), ...patch });
  return copy;
}

export function withoutCardStateEntry(prev: TaskCardStateMap, taskId: string): TaskCardStateMap {
  if (!prev.has(taskId)) return prev;
  const copy = new Map(prev);
  copy.delete(taskId);
  return copy;
}

export function toActionStatus(status: TaskDetail['status']): UiTaskActionStatus | null {
  const next = getNextStatus(status);
  return next === 'IN_PROGRESS' || next === 'COMPLETED' ? next : null;
}

export interface DueDateMeta {
  textClass: string;
  iconClass: string;
  label: string | null;
}

const DEFAULT_DUE_DATE_META: DueDateMeta = {
  textClass: 'text-slate-700',
  iconClass: 'text-slate-400',
  label: null,
};

export function getDueDateMeta(dueDate: string, status: TaskDetail['status']): DueDateMeta {
  if (status === 'COMPLETED') {
    return DEFAULT_DUE_DATE_META;
  }
  const todayKst = getTodayKstDateOnly();
  if (isPastDueDate(dueDate, todayKst)) {
    return { textClass: 'font-medium text-red-600', iconClass: 'text-red-500', label: '마감 초과' };
  }
  if (dueDate === todayKst) {
    return { textClass: 'font-medium text-orange-600', iconClass: 'text-orange-500', label: '오늘 마감' };
  }
  return DEFAULT_DUE_DATE_META;
}

