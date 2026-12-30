import { ROUTE_PATHS } from '@/lib/constants/ui.constants';
import type { TaskStatus } from '@/shared/task/task-status';

import { isTaskStatus } from './task-detail-guard';

export type TaskStatusFilterValue = 'ALL' | TaskStatus;
export const STATUS_QUERY_KEY = 'status';

export function parseTaskStatusFilter(value: string | null): TaskStatusFilterValue {
  return isTaskStatus(value) ? value : 'ALL';
}

export function buildTasksHref(assigneeId = '', status: TaskStatusFilterValue = 'ALL'): string {
  const params = new URLSearchParams();
  if (assigneeId) params.set(ASSIGNEE_QUERY_KEY, assigneeId);
  if (status !== 'ALL') params.set(STATUS_QUERY_KEY, status);
  const query = params.toString();
  return query ? `${ROUTE_PATHS.TASKS}?${query}` : ROUTE_PATHS.TASKS;
}

export const ASSIGNEE_QUERY_KEY = 'assigneeId';
export const TASKS_API_PATH = '/api/tasks';
export const USERS_API_PATH = '/api/users';

export function buildTaskDetailApiPath(taskId: string): string {
  return `${TASKS_API_PATH}/${encodeURIComponent(taskId)}`;
}
