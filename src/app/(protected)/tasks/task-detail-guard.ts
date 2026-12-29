import type { TaskDetail } from '@/shared/task/task.types';

import { isRecord, isTaskStatus } from './use-task-list';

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
    (value.elapsedSeconds === null || typeof value.elapsedSeconds === 'number')
  );
}

export function extractTaskDetail(data: unknown): TaskDetail | null {
  return isRecord(data) && isTaskDetail(data.task) ? data.task : null;
}

