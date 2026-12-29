import { TASK_STATUS, type TaskStatus } from '@/shared/task/task-status';
import type { TaskDetail } from '@/shared/task/task.types';

const VALID_TASK_STATUSES: ReadonlySet<string> = new Set<string>([
  TASK_STATUS.PENDING,
  TASK_STATUS.IN_PROGRESS,
  TASK_STATUS.COMPLETED,
]);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === 'string' && VALID_TASK_STATUSES.has(value);
}

export function isTaskDetail(value: unknown): value is TaskDetail {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.assigneeId === 'string' &&
    typeof value.assigneeName === 'string' &&
    typeof value.dueDate === 'string' &&
    isTaskStatus(value.status) &&
    typeof value.version === 'number' &&
    (value.memo === null || typeof value.memo === 'string') &&
    (value.startedAt === null || typeof value.startedAt === 'string') &&
    (value.completedAt === null || typeof value.completedAt === 'string') &&
    (value.elapsedSeconds === null || typeof value.elapsedSeconds === 'number') &&
    typeof value.createdAt === 'string'
  );
}

export function extractTaskDetail(data: unknown): TaskDetail | null {
  return isRecord(data) && isTaskDetail(data.task) ? data.task : null;
}

export function extractTaskDetails(data: unknown): TaskDetail[] | null {
  if (!isRecord(data) || !Array.isArray(data.tasks) || !data.tasks.every(isTaskDetail)) {
    return null;
  }

  return data.tasks;
}
