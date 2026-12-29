import 'server-only';

import type { Prisma } from '@prisma/client';

export const TASK_SELECT = {
  id: true,
  title: true,
  assigneeId: true,
  dueDate: true,
  memo: true,
  status: true,
  startedAt: true,
  completedAt: true,
  createdAt: true,
  version: true,
  assignee: {
    select: {
      displayName: true,
    },
  },
} satisfies Prisma.TaskSelect;

export const TASK_LIST_ORDER_BY: readonly Prisma.TaskOrderByWithRelationInput[] = [{ dueDate: 'asc' }, { id: 'asc' }];

export const UPDATABLE_TASK_FIELDS = ['title', 'assigneeId', 'dueDate', 'memo'] as const;

export type SelectedTaskRow = Prisma.TaskGetPayload<{ select: typeof TASK_SELECT }>;
