import 'server-only';

import { prisma } from '@/server/db/prisma';
import { AppError } from '@/server/http/app-error';
import type { AuthenticatedUser } from '@/server/http/with-api-handler';
import { notifyTaskCompleted } from '@/server/notifications/discord-notifier';
import { ERROR_CODE } from '@/shared/api/error-codes';
import { getPreviousStatus, TASK_STATUS } from '@/shared/task/task-status';
import type { ChangeStatusInput } from '@/shared/task/task.schemas';
import type { NotificationResult, TaskDetail } from '@/shared/task/task.types';

import { clock } from './clock';
import { toTaskDetail } from './task.mapper';
import { TASK_SELECT } from './task.select';

const ADMIN_ROLE = 'ADMIN';
const NOT_FOUND_MESSAGE = '업무를 찾을 수 없습니다.';
const FORBIDDEN_MESSAGE = '업무 상태를 변경할 권한이 없습니다.';
const CONFLICT_MESSAGE = '업무 상태가 이미 변경되었거나 허용되지 않는 전이입니다.';

export interface ChangeTaskStatusInput {
  id: string;
  status: ChangeStatusInput['status'];
  version: number;
  user: AuthenticatedUser;
  requestId?: string;
}

export interface ChangeTaskStatusResult {
  task: TaskDetail;
  notification: NotificationResult;
}

export async function changeTaskStatus({
  id,
  status,
  version,
  user,
  requestId,
}: ChangeTaskStatusInput): Promise<ChangeTaskStatusResult> {
  const prevStatus = getPreviousStatus(status);
  if (prevStatus === null) {
    throw new AppError(ERROR_CODE.CONFLICT, CONFLICT_MESSAGE);
  }

  const now = clock.now();
  const timestampData = status === TASK_STATUS.IN_PROGRESS ? { startedAt: now } : { completedAt: now };

  const task = await prisma.$transaction(async (tx) => {
    const updated = await tx.task.updateMany({
      where: {
        id,
        version,
        deletedAt: null,
        status: prevStatus,
        ...(user.role !== ADMIN_ROLE ? { assigneeId: user.id } : {}),
      },
      data: {
        status,
        ...timestampData,
        version: { increment: 1 },
      },
    });

    if (updated.count === 0) {
      const existing = await tx.task.findUnique({
        where: { id },
        select: { assigneeId: true, deletedAt: true },
      });

      if (!existing || existing.deletedAt !== null) {
        throw new AppError(ERROR_CODE.NOT_FOUND, NOT_FOUND_MESSAGE);
      }

      if (user.role !== ADMIN_ROLE && existing.assigneeId !== user.id) {
        throw new AppError(ERROR_CODE.FORBIDDEN, FORBIDDEN_MESSAGE);
      }

      throw new AppError(ERROR_CODE.CONFLICT, CONFLICT_MESSAGE);
    }

    const row = await tx.task.findUnique({
      where: { id },
      select: TASK_SELECT,
    });

    if (!row) {
      throw new AppError(ERROR_CODE.NOT_FOUND, NOT_FOUND_MESSAGE);
    }

    return toTaskDetail(row);
  });

  let notification: NotificationResult = null;
  if (status === TASK_STATUS.COMPLETED && task.completedAt !== null && task.elapsedSeconds !== null) {
    notification = await notifyTaskCompleted(
      {
        taskId: task.id,
        title: task.title,
        assigneeName: task.assigneeName,
        completedAt: task.completedAt,
        elapsedSeconds: task.elapsedSeconds,
      },
      requestId !== undefined ? { requestId } : undefined,
    );
  }

  return { task, notification };
}
