import { z } from 'zod';

import { TASK_STATUS } from './task-status';
import { isValidDateOnly } from '../time/date-only';

export const TITLE_MAX_LENGTH = 100;
export const MEMO_MAX_LENGTH = 2000;
export const PAST_DUE_DATE_MESSAGE = '마감일은 오늘 이후 날짜만 선택할 수 있습니다.';

export const uuidSchema = z.string().uuid('올바른 식별자 형식이 아닙니다.');

export const titleSchema = z
  .string()
  .trim()
  .min(1, '업무명을 입력해 주세요.')
  .max(TITLE_MAX_LENGTH, `업무명은 ${TITLE_MAX_LENGTH}자 이하로 입력해 주세요.`);

export const memoSchema = z
  .string()
  .max(MEMO_MAX_LENGTH, `메모는 ${MEMO_MAX_LENGTH}자 이하로 입력해 주세요.`)
  .nullable()
  .optional()
  .transform((value) => (value === undefined || value === '' ? null : value));

export const dueDateSchema = z.string().refine(isValidDateOnly, '유효한 날짜 형식(YYYY-MM-DD)이어야 합니다.');

export const versionSchema = z.number().int('버전은 정수여야 합니다.').min(0, '버전은 0 이상이어야 합니다.');

const nextTaskStatusSchema = z.enum([TASK_STATUS.IN_PROGRESS, TASK_STATUS.COMPLETED]);

export const createTaskSchema = z
  .object({
    title: titleSchema,
    assigneeId: uuidSchema,
    dueDate: dueDateSchema,
    memo: memoSchema,
    requestId: uuidSchema,
  })
  .strict();

export const updateTaskSchema = z
  .object({
    title: titleSchema,
    assigneeId: uuidSchema,
    dueDate: dueDateSchema,
    memo: memoSchema,
    version: versionSchema,
  })
  .strict();

export const deleteTaskSchema = z
  .object({
    version: versionSchema,
  })
  .strict();

export const changeStatusSchema = z
  .object({
    status: nextTaskStatusSchema,
    version: versionSchema,
  })
  .strict();

export const taskListQuerySchema = z
  .object({
    assigneeId: uuidSchema.optional(),
  })
  .strict();

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type DeleteTaskInput = z.infer<typeof deleteTaskSchema>;
export type ChangeStatusInput = z.infer<typeof changeStatusSchema>;
export type TaskListQuery = z.infer<typeof taskListQuerySchema>;
