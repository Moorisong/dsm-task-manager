import 'server-only';

import { Prisma } from '@prisma/client';

import { prisma } from '@/server/db/prisma';
import { AppError } from '@/server/http/app-error';
import { ERROR_CODE } from '@/shared/api/error-codes';

export const TASK_NOT_FOUND_MESSAGE = '업무를 찾을 수 없습니다.';
export const TASK_CONFLICT_MESSAGE = '최신 데이터를 확인해 주세요.';
export const INVALID_ASSIGNEE_MESSAGE = '입력값을 확인해 주세요.';
export const ASSIGNEE_NOT_FOUND_MESSAGE = '존재하지 않는 담당자입니다.';

export const PRISMA_UNIQUE_VIOLATION_CODE = 'P2002';
export const PRISMA_FOREIGN_KEY_VIOLATION_CODE = 'P2003';

export function createAssigneeNotFoundError(): AppError {
  return new AppError(ERROR_CODE.VALIDATION_ERROR, INVALID_ASSIGNEE_MESSAGE, {
    assigneeId: [ASSIGNEE_NOT_FOUND_MESSAGE],
  });
}

export function isPrismaKnownRequestErrorWithCode(
  error: unknown,
  code: string,
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

export async function resolveFailedUpdate(id: string, tx?: Prisma.TransactionClient): Promise<never> {
  const client = tx ?? prisma;
  const existing = await client.task.findUnique({
    where: { id },
    select: { deletedAt: true },
  });

  if (!existing || existing.deletedAt !== null) {
    throw new AppError(ERROR_CODE.NOT_FOUND, TASK_NOT_FOUND_MESSAGE);
  }

  throw new AppError(ERROR_CODE.CONFLICT, TASK_CONFLICT_MESSAGE);
}
