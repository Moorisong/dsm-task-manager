import 'server-only';

import { AppError } from '@/server/http/app-error';
import { logServerError } from '@/server/http/logger';
import { parseJsonBody } from '@/server/http/parse';
import { jsonOk, noContent } from '@/server/http/respond';
import { withDynamicApiHandler } from '@/server/http/with-api-handler';
import { getTaskDetail } from '@/server/tasks/task-query.service';
import { deleteTask, updateTask } from '@/server/tasks/task-update.service';
import { ERROR_CODE } from '@/shared/api/error-codes';
import { deleteTaskSchema, updateTaskSchema, uuidSchema } from '@/shared/task/task.schemas';

const GET_TASK_ACTION = 'GET_TASK';
const UPDATE_TASK_ACTION = 'UPDATE_TASK';
const DELETE_TASK_ACTION = 'DELETE_TASK';
const INVALID_ID_MESSAGE = '입력값을 확인해 주세요.';
const INVALID_UUID_MESSAGE = '올바른 식별자 형식이 아닙니다.';

function parseTaskId(rawId: string | undefined): string {
  const parsed = uuidSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new AppError(ERROR_CODE.VALIDATION_ERROR, INVALID_ID_MESSAGE, {
      id: [INVALID_UUID_MESSAGE],
    });
  }

  return parsed.data;
}

export const GET = withDynamicApiHandler<{ id: string }>(
  { access: 'user', mutation: false, action: GET_TASK_ACTION },
  async ({ params }) => {
    const id = parseTaskId(params.id);
    const task = await getTaskDetail(id);
    return jsonOk({ task });
  },
);

export const PATCH = withDynamicApiHandler<{ id: string }>(
  { access: 'admin', mutation: true, action: UPDATE_TASK_ACTION },
  async ({ request, params, requestId }) => {
    const id = parseTaskId(params.id);
    const input = await parseJsonBody(request, updateTaskSchema);

    try {
      const task = await updateTask(id, input);
      return jsonOk({ task });
    } catch (error: unknown) {
      if (error instanceof AppError && error.code === ERROR_CODE.CONFLICT) {
        logServerError({
          requestId,
          action: UPDATE_TASK_ACTION,
          taskId: id,
          code: error.code,
        });
      }

      throw error;
    }
  },
);

export const DELETE = withDynamicApiHandler<{ id: string }>(
  { access: 'admin', mutation: true, action: DELETE_TASK_ACTION },
  async ({ request, params, requestId }) => {
    const id = parseTaskId(params.id);
    const input = await parseJsonBody(request, deleteTaskSchema);

    try {
      await deleteTask(id, input.version);
      return noContent();
    } catch (error: unknown) {
      if (error instanceof AppError && error.code === ERROR_CODE.CONFLICT) {
        logServerError({
          requestId,
          action: DELETE_TASK_ACTION,
          taskId: id,
          code: error.code,
        });
      }

      throw error;
    }
  },
);
