import type { TaskDetail } from '@/shared/task/task.types';

function compareCreatedAtDesc(a: TaskDetail, b: TaskDetail): number {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt);
}

export function sortTasks(tasks: readonly TaskDetail[]): TaskDetail[] {
  return [...tasks].sort((a, b) => {
    const createdDiff = compareCreatedAtDesc(a, b);
    if (createdDiff !== 0) return createdDiff;
    return a.id.localeCompare(b.id);
  });
}
