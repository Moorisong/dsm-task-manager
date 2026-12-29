import 'server-only';

import { prisma } from '@/server/db/prisma';
import { AppError } from '@/server/http/app-error';
import { userExists } from '@/server/users/user.service';
import { ERROR_CODE } from '@/shared/api/error-codes';
import type { TaskDetail, TaskSummary } from '@/shared/task/task.types';

import { createAssigneeNotFoundError, TASK_NOT_FOUND_MESSAGE } from './task-conflict';
import { toTaskDetail, toTaskSummary } from './task.mapper';
import { TASK_LIST_ORDER_BY, TASK_SELECT } from './task.select';

export interface ListTasksOptions {
  assigneeId?: string | undefined;
}

export async function listTasks({ assigneeId }: ListTasksOptions = {}): Promise<TaskSummary[]> {
  if (assigneeId !== undefined) {
    const exists = await userExists(assigneeId);
    if (!exists) {
      throw createAssigneeNotFoundError();
    }
  }

  const rows = await prisma.task.findMany({
    where: {
      deletedAt: null,
      ...(assigneeId !== undefined ? { assigneeId } : {}),
    },
    orderBy: [...TASK_LIST_ORDER_BY],
    select: TASK_SELECT,
  });

  return rows.map(toTaskSummary);
}

export async function getTaskDetail(id: string): Promise<TaskDetail> {
  const row = await prisma.task.findFirst({
    where: { id, deletedAt: null },
    select: TASK_SELECT,
  });

  if (!row) {
    throw new AppError(ERROR_CODE.NOT_FOUND, TASK_NOT_FOUND_MESSAGE);
  }

  return toTaskDetail(row);
}
