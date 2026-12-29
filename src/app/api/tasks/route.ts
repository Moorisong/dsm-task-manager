import 'server-only';

import { AppError } from '@/server/http/app-error';
import { logServerError } from '@/server/http/logger';
import { parseJsonBody, parseQuery } from '@/server/http/parse';
import { jsonOk } from '@/server/http/respond';
import { withApiHandler } from '@/server/http/with-api-handler';
import { createTask } from '@/server/tasks/task-create.service';
import { listTasks } from '@/server/tasks/task-query.service';
import { ERROR_CODE } from '@/shared/api/error-codes';
import { createTaskSchema, taskListQuerySchema } from '@/shared/task/task.schemas';

const LIST_TASKS_ACTION = 'LIST_TASKS';
const CREATE_TASK_ACTION = 'CREATE_TASK';
const CREATED_STATUS = 201;
const OK_STATUS = 200;

export const GET = withApiHandler(
  { access: 'user', mutation: false, action: LIST_TASKS_ACTION },
  async ({ request }) => {
    const query = parseQuery(request.url, taskListQuerySchema);
    const tasks = await listTasks({ assigneeId: query.assigneeId });
    return jsonOk({ tasks });
  },
);

export const POST = withApiHandler(
  { access: 'admin', mutation: true, action: CREATE_TASK_ACTION },
  async ({ request, requestId }) => {
    const input = await parseJsonBody(request, createTaskSchema);

    try {
      const { task, created } = await createTask(input);
      return jsonOk({ task }, created ? CREATED_STATUS : OK_STATUS);
    } catch (error: unknown) {
      if (error instanceof AppError && error.code === ERROR_CODE.CONFLICT) {
        logServerError({
          requestId,
          action: CREATE_TASK_ACTION,
          code: error.code,
        });
      }

      throw error;
    }
  },
);
