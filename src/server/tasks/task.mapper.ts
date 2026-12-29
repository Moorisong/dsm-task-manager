import 'server-only';

import { TASK_STATUS } from '@/shared/task/task-status';
import type { TaskDetail, TaskSummary } from '@/shared/task/task.types';
import { toDateOnlyString } from '@/shared/time/date-only';
import { computeElapsedSeconds } from '@/shared/time/elapsed';

import type { SelectedTaskRow } from './task.select';

export function toTaskSummary(row: SelectedTaskRow): TaskSummary {
  return {
    id: row.id,
    title: row.title,
    assigneeId: row.assigneeId,
    assigneeName: row.assignee.displayName,
    dueDate: toDateOnlyString(row.dueDate),
    status: row.status,
    version: row.version,
  };
}

export function toTaskDetail(row: SelectedTaskRow): TaskDetail {
  const summary = toTaskSummary(row);
  const elapsedSeconds =
    row.status === TASK_STATUS.COMPLETED ? computeElapsedSeconds(row.startedAt, row.completedAt) : null;

  return {
    ...summary,
    memo: row.memo ?? null,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    elapsedSeconds,
    createdAt: row.createdAt.toISOString(),
  };
}
