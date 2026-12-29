import 'server-only';

import type { Prisma } from '@prisma/client';

import { prisma } from '@/server/db/prisma';
import { userExists } from '@/server/users/user.service';
import type { UpdateTaskInput } from '@/shared/task/task.schemas';
import type { TaskDetail } from '@/shared/task/task.types';
import { fromDateOnlyString } from '@/shared/time/date-only';

import { clock } from './clock';
import {
  createAssigneeNotFoundError,
  isPrismaKnownRequestErrorWithCode,
  PRISMA_FOREIGN_KEY_VIOLATION_CODE,
  resolveFailedUpdate,
} from './task-conflict';
import { toTaskDetail } from './task.mapper';
import { TASK_SELECT, UPDATABLE_TASK_FIELDS } from './task.select';

type UpdatableField = (typeof UPDATABLE_TASK_FIELDS)[number];

function buildUpdateData(input: UpdateTaskInput): Prisma.TaskUncheckedUpdateManyInput {
  const fields = {
    title: input.title.trim(),
    assigneeId: input.assigneeId,
    dueDate: fromDateOnlyString(input.dueDate),
    memo: input.memo === '' ? null : (input.memo ?? null),
  } satisfies Record<UpdatableField, string | Date | null>;

  return {
    title: fields.title,
    assigneeId: fields.assigneeId,
    dueDate: fields.dueDate,
    memo: fields.memo,
    version: { increment: 1 },
  };
}

export async function updateTask(id: string, input: UpdateTaskInput): Promise<TaskDetail> {
  const exists = await userExists(input.assigneeId);
  if (!exists) {
    throw createAssigneeNotFoundError();
  }

  const data = buildUpdateData(input);

  try {
    return await prisma.$transaction(async (tx) => {
      const updated = await tx.task.updateMany({
        where: {
          id,
          version: input.version,
          deletedAt: null,
        },
        data,
      });

      if (updated.count === 0) {
        return resolveFailedUpdate(id, tx);
      }

      const row = await tx.task.findUnique({
        where: { id },
        select: TASK_SELECT,
      });

      if (!row) {
        return resolveFailedUpdate(id, tx);
      }

      return toTaskDetail(row);
    });
  } catch (error: unknown) {
    if (isPrismaKnownRequestErrorWithCode(error, PRISMA_FOREIGN_KEY_VIOLATION_CODE)) {
      throw createAssigneeNotFoundError();
    }

    throw error;
  }
}

export async function deleteTask(id: string, version: number): Promise<void> {
  const updated = await prisma.task.updateMany({
    where: {
      id,
      version,
      deletedAt: null,
    },
    data: {
      deletedAt: clock.now(),
      version: { increment: 1 },
    },
  });

  if (updated.count === 0) {
    await resolveFailedUpdate(id);
  }
}
