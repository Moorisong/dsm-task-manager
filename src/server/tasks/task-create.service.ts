import 'server-only';

import type { Prisma } from '@prisma/client';

import { prisma } from '@/server/db/prisma';
import { AppError } from '@/server/http/app-error';
import { userExists } from '@/server/users/user.service';
import { ERROR_CODE } from '@/shared/api/error-codes';
import { TASK_STATUS } from '@/shared/task/task-status';
import { PAST_DUE_DATE_MESSAGE, type CreateTaskInput } from '@/shared/task/task.schemas';
import type { TaskDetail } from '@/shared/task/task.types';
import {
  fromDateOnlyString,
  getTodayKstDateOnly,
  isDueDateAllowedForCreate,
  toDateOnlyString,
} from '@/shared/time/date-only';

import { clock } from './clock';

import {
  createAssigneeNotFoundError,
  isPrismaKnownRequestErrorWithCode,
  PRISMA_FOREIGN_KEY_VIOLATION_CODE,
  PRISMA_UNIQUE_VIOLATION_CODE,
} from './task-conflict';
import { toTaskDetail } from './task.mapper';
import { TASK_SELECT, type SelectedTaskRow } from './task.select';

const REQUEST_ID_CONFLICT_MESSAGE = '요청이 충돌했습니다. 목록을 확인해 주세요.';
const INITIAL_TASK_VERSION = 0;

const IDEMPOTENCY_SELECT = {
  ...TASK_SELECT,
  deletedAt: true,
} satisfies Prisma.TaskSelect;

type IdempotentTaskRow = SelectedTaskRow & {
  deletedAt: Date | null;
};

interface NormalizedCreateTask {
  title: string;
  assigneeId: string;
  dueDate: string;
  memo: string | null;
  requestId: string;
}

export interface CreateTaskResult {
  task: TaskDetail;
  created: boolean;
}

function normalizeCreateInput(input: CreateTaskInput): NormalizedCreateTask {
  return {
    title: input.title.trim(),
    assigneeId: input.assigneeId,
    dueDate: input.dueDate,
    memo: input.memo === '' ? null : (input.memo ?? null),
    requestId: input.requestId,
  };
}

function isSameCreateRequest(existing: IdempotentTaskRow, normalized: NormalizedCreateTask): boolean {
  return (
    existing.title === normalized.title &&
    existing.assigneeId === normalized.assigneeId &&
    toDateOnlyString(existing.dueDate) === normalized.dueDate &&
    (existing.memo ?? null) === normalized.memo
  );
}

function resolveExistingRequest(existing: IdempotentTaskRow, normalized: NormalizedCreateTask): CreateTaskResult {
  if (
    isSameCreateRequest(existing, normalized) &&
    existing.version === INITIAL_TASK_VERSION &&
    existing.deletedAt === null
  ) {
    return {
      task: toTaskDetail(existing),
      created: false,
    };
  }

  throw new AppError(ERROR_CODE.CONFLICT, REQUEST_ID_CONFLICT_MESSAGE);
}

function isRequestIdUniqueViolation(error: unknown): boolean {
  if (!isPrismaKnownRequestErrorWithCode(error, PRISMA_UNIQUE_VIOLATION_CODE)) {
    return false;
  }

  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return target.includes('requestId') || target.includes('request_id');
  }
  if (typeof target === 'string') {
    return target.includes('requestId') || target.includes('request_id');
  }

  return true;
}

export async function createTask(input: CreateTaskInput): Promise<CreateTaskResult> {
  const normalized = normalizeCreateInput(input);

  const exists = await userExists(normalized.assigneeId);
  if (!exists) {
    throw createAssigneeNotFoundError();
  }

  const existing = await prisma.task.findUnique({
    where: { requestId: normalized.requestId },
    select: IDEMPOTENCY_SELECT,
  });

  if (existing) {
    return resolveExistingRequest(existing, normalized);
  }

  if (!isDueDateAllowedForCreate(normalized.dueDate, getTodayKstDateOnly(clock.now()))) {
    throw new AppError(ERROR_CODE.VALIDATION_ERROR, '입력값을 확인해 주세요.', {
      dueDate: [PAST_DUE_DATE_MESSAGE],
    });
  }

  try {
    const created = await prisma.task.create({
      data: {
        title: normalized.title,
        assigneeId: normalized.assigneeId,
        dueDate: fromDateOnlyString(normalized.dueDate),
        memo: normalized.memo,
        requestId: normalized.requestId,
        status: TASK_STATUS.PENDING,
        startedAt: null,
        completedAt: null,
        version: INITIAL_TASK_VERSION,
      },
      select: TASK_SELECT,
    });

    return {
      task: toTaskDetail(created),
      created: true,
    };
  } catch (error: unknown) {
    if (isPrismaKnownRequestErrorWithCode(error, PRISMA_FOREIGN_KEY_VIOLATION_CODE)) {
      throw createAssigneeNotFoundError();
    }

    if (isRequestIdUniqueViolation(error)) {
      const raced = await prisma.task.findUnique({
        where: { requestId: normalized.requestId },
        select: IDEMPOTENCY_SELECT,
      });

      if (raced) {
        return resolveExistingRequest(raced, normalized);
      }

      throw new AppError(ERROR_CODE.CONFLICT, REQUEST_ID_CONFLICT_MESSAGE);
    }

    throw error;
  }
}
