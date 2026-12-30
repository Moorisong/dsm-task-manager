import type { UiTaskActionStatus } from '@/lib/constants/ui.constants';
import { getNextStatus } from '@/shared/task/task-status';
import type { TaskDetail } from '@/shared/task/task.types';
import { fromDateOnlyString, getTodayKstDateOnly, isPastDueDate, isValidDateOnly } from '@/shared/time/date-only';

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
  badgeClass: string;
}

const DEFAULT_DUE_DATE_META: DueDateMeta = {
  textClass: 'text-slate-700',
  iconClass: 'text-slate-400',
  label: null,
  badgeClass: '',
};

const MS_PER_DAY = 86_400_000;
const UPCOMING_DEADLINE_DAYS = 3;

export function getDueDateMeta(
  dueDate: string,
  status: TaskDetail['status'],
  todayKst = getTodayKstDateOnly(),
): DueDateMeta {
  if (status === 'COMPLETED' || !isValidDateOnly(dueDate)) {
    return DEFAULT_DUE_DATE_META;
  }
  if (isPastDueDate(dueDate, todayKst)) {
    return {
      textClass: 'font-semibold text-red-700',
      iconClass: 'text-red-600',
      label: '마감 초과',
      badgeClass: 'bg-red-50 text-red-700',
    };
  }
  if (dueDate === todayKst) {
    return {
      textClass: 'font-semibold text-orange-700',
      iconClass: 'text-orange-600',
      label: '오늘 마감',
      badgeClass: 'bg-orange-50 text-orange-700',
    };
  }
  const daysLeft = (fromDateOnlyString(dueDate).getTime() - fromDateOnlyString(todayKst).getTime()) / MS_PER_DAY;
  if (daysLeft <= UPCOMING_DEADLINE_DAYS) {
    return {
      textClass: 'font-semibold text-amber-800',
      iconClass: 'text-amber-600',
      label: `D-${daysLeft}`,
      badgeClass: 'bg-amber-50 text-amber-800',
    };
  }
  return DEFAULT_DUE_DATE_META;
}
