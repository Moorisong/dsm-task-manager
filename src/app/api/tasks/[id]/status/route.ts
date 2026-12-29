import { AppError } from '@/server/http/app-error';
import { parseJsonBody } from '@/server/http/parse';
import { jsonOk } from '@/server/http/respond';
import { withDynamicApiHandler } from '@/server/http/with-api-handler';
import { changeTaskStatus } from '@/server/tasks/task-status.service';
import { ERROR_CODE } from '@/shared/api/error-codes';
import { changeStatusSchema, uuidSchema } from '@/shared/task/task.schemas';

const CHANGE_TASK_STATUS_ACTION = 'CHANGE_TASK_STATUS';
const INVALID_TASK_ID_MESSAGE = '유효하지 않은 업무 식별자입니다.';

export const PATCH = withDynamicApiHandler<{ id: string }>(
  { access: 'user', mutation: true, action: CHANGE_TASK_STATUS_ACTION },
  async ({ request, user, requestId, params }) => {
    const parsedId = uuidSchema.safeParse(params.id);
    if (!parsedId.success) {
      const idMessage = parsedId.error.issues[0]?.message ?? INVALID_TASK_ID_MESSAGE;
      throw new AppError(ERROR_CODE.VALIDATION_ERROR, INVALID_TASK_ID_MESSAGE, { id: [idMessage] });
    }

    const body = await parseJsonBody(request, changeStatusSchema);
    const { task, notification } = await changeTaskStatus({
      id: parsedId.data,
      status: body.status,
      version: body.version,
      user,
      requestId,
    });

    return jsonOk({ task, notification });
  },
);
