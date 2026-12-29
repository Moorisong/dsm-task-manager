import type { TaskStatus } from './task-status';

export interface TaskSummary {
  id: string;
  title: string;
  assigneeId: string;
  assigneeName: string;
  dueDate: string;
  status: TaskStatus;
  version: number;
}

export interface TaskDetail extends TaskSummary {
  memo: string | null;
  startedAt: string | null;
  completedAt: string | null;
  elapsedSeconds: number | null;
  createdAt: string;
}

export type NotificationResult = 'sent' | 'failed' | null;
