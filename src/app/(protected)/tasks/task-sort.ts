import type { TaskDetail } from '@/shared/task/task.types';

export type TaskSortOrder = 'dueDate' | 'createdAt';

export function sortTasks(tasks: readonly TaskDetail[], order: TaskSortOrder = 'dueDate'): TaskDetail[] {
  return [...tasks].sort((a, b) => {
    if (order === 'dueDate') {
      // 완료 업무는 뒤로 보내고 미완료 업무의 가까운 마감일을 우선한다.
      const completedDiff = Number(a.status === 'COMPLETED') - Number(b.status === 'COMPLETED');
      if (completedDiff !== 0) return completedDiff;
      const dueDiff = a.dueDate.localeCompare(b.dueDate);
      if (dueDiff !== 0) return dueDiff;
    }

    const createdDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (createdDiff !== 0) return createdDiff;
    return a.id.localeCompare(b.id);
  });
}
