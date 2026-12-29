import type { TaskDetail } from '@/shared/task/task.types';
import { getTodayKstDateOnly, isPastDueDate } from '@/shared/time/date-only';

import type { TaskStatusFilterValue } from './task-status-filter';

function getAllViewPriority(task: TaskDetail, todayKst: string): number {
  if (task.status === 'COMPLETED') {
    return 5;
  }
  if (isPastDueDate(task.dueDate, todayKst)) {
    return 1;
  }
  if (task.dueDate === todayKst) {
    return 2;
  }
  return task.status === 'IN_PROGRESS' ? 3 : 4;
}

function compareCompletedAtDesc(a: TaskDetail, b: TaskDetail): number {
  const aTime = a.completedAt ? Date.parse(a.completedAt) : 0;
  const bTime = b.completedAt ? Date.parse(b.completedAt) : 0;
  return bTime - aTime;
}

export function sortTasks(tasks: readonly TaskDetail[], statusFilter: TaskStatusFilterValue): TaskDetail[] {
  const todayKst = getTodayKstDateOnly();
  const sorted = [...tasks];

  sorted.sort((a, b) => {
    if (statusFilter === 'PENDING' || statusFilter === 'IN_PROGRESS') {
      const dueDiff = a.dueDate.localeCompare(b.dueDate);
      if (dueDiff !== 0) return dueDiff;
      return a.id.localeCompare(b.id);
    }

    if (statusFilter === 'COMPLETED') {
      const completedDiff = compareCompletedAtDesc(a, b);
      if (completedDiff !== 0) return completedDiff;
      return a.id.localeCompare(b.id);
    }

    const priorityDiff = getAllViewPriority(a, todayKst) - getAllViewPriority(b, todayKst);
    if (priorityDiff !== 0) return priorityDiff;

    if (a.status === 'COMPLETED') {
      const completedDiff = compareCompletedAtDesc(a, b);
      if (completedDiff !== 0) return completedDiff;
      return a.id.localeCompare(b.id);
    }

    if (a.dueDate === todayKst && b.dueDate === todayKst) {
      const statusOrder = (status: TaskDetail['status']) => (status === 'IN_PROGRESS' ? 0 : 1);
      const statusDiff = statusOrder(a.status) - statusOrder(b.status);
      if (statusDiff !== 0) return statusDiff;
      return a.id.localeCompare(b.id);
    }

    const dueDiff = a.dueDate.localeCompare(b.dueDate);
    if (dueDiff !== 0) return dueDiff;
    return a.id.localeCompare(b.id);
  });

  return sorted;
}

