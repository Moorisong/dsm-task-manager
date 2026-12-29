export const ASSIGNEE_QUERY_KEY = 'assigneeId';
export const TASKS_API_PATH = '/api/tasks';
export const USERS_API_PATH = '/api/users';

export function buildTaskDetailApiPath(taskId: string): string {
  return `${TASKS_API_PATH}/${encodeURIComponent(taskId)}`;
}

