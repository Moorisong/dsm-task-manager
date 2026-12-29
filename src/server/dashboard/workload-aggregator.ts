import type { AssigneeWorkload, DashboardResponse, DashboardTotals } from '@/shared/dashboard/dashboard.types';
import { TASK_STATUS, type TaskStatus } from '@/shared/task/task-status';
import type { UserSummary } from '@/shared/user/user.types';

type StatusMetricKey = 'pending' | 'inProgress' | 'completed';

export const STATUS_TO_METRIC: ReadonlyMap<TaskStatus, StatusMetricKey> = new Map<TaskStatus, StatusMetricKey>([
  [TASK_STATUS.PENDING, 'pending'],
  [TASK_STATUS.IN_PROGRESS, 'inProgress'],
  [TASK_STATUS.COMPLETED, 'completed'],
]);

export interface TaskStatusGroupRow {
  assigneeId: string;
  status: TaskStatus;
  _count: {
    _all: number;
  };
}

function createEmptyTotals(): DashboardTotals {
  return {
    total: 0,
    pending: 0,
    inProgress: 0,
    completed: 0,
    remaining: 0,
  };
}

export function aggregateWorkload(
  users: readonly UserSummary[],
  groupRows: readonly TaskStatusGroupRow[],
): DashboardResponse {
  const workloadByAssignee = new Map<string, AssigneeWorkload>();
  const assignees: AssigneeWorkload[] = users.map((user) => {
    const entry: AssigneeWorkload = {
      assigneeId: user.id,
      assigneeName: user.displayName,
      ...createEmptyTotals(),
    };
    workloadByAssignee.set(user.id, entry);
    return entry;
  });

  for (const row of groupRows) {
    const entry = workloadByAssignee.get(row.assigneeId);
    const metric = STATUS_TO_METRIC.get(row.status);
    if (!entry || !metric) {
      continue;
    }

    entry[metric] += row._count._all;
  }

  const totals = createEmptyTotals();

  for (const assignee of assignees) {
    assignee.remaining = assignee.pending + assignee.inProgress;
    assignee.total = assignee.remaining + assignee.completed;

    totals.pending += assignee.pending;
    totals.inProgress += assignee.inProgress;
    totals.completed += assignee.completed;
    totals.remaining += assignee.remaining;
    totals.total += assignee.total;
  }

  return { totals, assignees };
}
