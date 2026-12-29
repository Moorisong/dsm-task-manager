import 'server-only';

import type { ErrorCode } from '@/shared/api/error-codes';

export interface ServerErrorLogInput {
  requestId: string;
  action: string;
  taskId?: string;
  code: ErrorCode;
}

export function logServerError({ requestId, action, taskId, code }: ServerErrorLogInput): void {
  const payload = {
    level: 'error' as const,
    requestId,
    action,
    ...(taskId !== undefined ? { taskId } : {}),
    code,
  };

  console.error(JSON.stringify(payload));
}
