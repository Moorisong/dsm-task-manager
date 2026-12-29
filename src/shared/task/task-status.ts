export const TASK_STATUS = {
  PENDING: 'PENDING',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
} as const;

export type TaskStatus = (typeof TASK_STATUS)[keyof typeof TASK_STATUS];

export const NEXT_STATUS: ReadonlyMap<TaskStatus, TaskStatus> = new Map<TaskStatus, TaskStatus>([
  [TASK_STATUS.PENDING, TASK_STATUS.IN_PROGRESS],
  [TASK_STATUS.IN_PROGRESS, TASK_STATUS.COMPLETED],
]);

export const PREVIOUS_STATUS: ReadonlyMap<TaskStatus, TaskStatus> = new Map<TaskStatus, TaskStatus>(
  Array.from(NEXT_STATUS.entries(), ([from, to]) => [to, from]),
);

export function getNextStatus(status: TaskStatus): TaskStatus | null {
  return NEXT_STATUS.get(status) ?? null;
}

export function getPreviousStatus(status: TaskStatus): TaskStatus | null {
  return PREVIOUS_STATUS.get(status) ?? null;
}

export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  return NEXT_STATUS.get(from) === to;
}
