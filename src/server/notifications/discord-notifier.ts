import 'server-only';

import { getEnv } from '@/server/config/env';

import { buildCompletionMessage, type CompletionNotificationPayload } from './completion-message';
import {
  DISCORD_TIMEOUT_MS,
  NOTIFY_ACTION,
  NOTIFY_ERROR_CODE,
  type NotifyErrorCode,
} from './notification.constants';

const JSON_CONTENT_TYPE = 'application/json';
const TIMEOUT_ERROR_NAME = 'TimeoutError';
const ABORT_ERROR_NAME = 'AbortError';

export const notificationTransport = {
  fetch: (...args: Parameters<typeof fetch>): Promise<Response> => fetch(...args),
};

export interface NotifyTaskCompletedDeps {
  fetchImpl?: typeof fetch;
  webhookUrl?: string | undefined;
  requestId?: string;
}

export type NotifyOutcome = 'sent' | 'failed';

function logNotifyError(code: NotifyErrorCode, taskId: string, requestId: string): void {
  const payload = {
    level: 'error' as const,
    requestId,
    action: NOTIFY_ACTION,
    taskId,
    code,
  };

  console.error(JSON.stringify(payload));
}

function isTimeoutError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('name' in error)) {
    return false;
  }

  return error.name === TIMEOUT_ERROR_NAME || error.name === ABORT_ERROR_NAME;
}

function resolveWebhookUrl(deps?: NotifyTaskCompletedDeps): string | undefined {
  if (deps && Object.prototype.hasOwnProperty.call(deps, 'webhookUrl')) {
    const trimmed = deps.webhookUrl?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  }

  try {
    const envUrl = getEnv().DISCORD_WEBHOOK_URL?.trim();
    return envUrl && envUrl.length > 0 ? envUrl : undefined;
  } catch {
    return undefined;
  }
}

export async function notifyTaskCompleted(
  payload: CompletionNotificationPayload,
  deps?: NotifyTaskCompletedDeps,
): Promise<NotifyOutcome> {
  const requestId = deps?.requestId ?? crypto.randomUUID();
  const webhookUrl = resolveWebhookUrl(deps);

  if (!webhookUrl) {
    logNotifyError(NOTIFY_ERROR_CODE.DISCORD_NOT_CONFIGURED, payload.taskId, requestId);
    return 'failed';
  }

  const fetchImpl = deps?.fetchImpl ?? notificationTransport.fetch;

  try {
    const body = JSON.stringify(buildCompletionMessage(payload));
    const response = await fetchImpl(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': JSON_CONTENT_TYPE,
      },
      body,
      signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
    });

    if (!response.ok) {
      logNotifyError(NOTIFY_ERROR_CODE.DISCORD_HTTP_ERROR, payload.taskId, requestId);
      return 'failed';
    }

    return 'sent';
  } catch (error: unknown) {
    const code = isTimeoutError(error) ? NOTIFY_ERROR_CODE.DISCORD_TIMEOUT : NOTIFY_ERROR_CODE.DISCORD_NETWORK_ERROR;
    logNotifyError(code, payload.taskId, requestId);
    return 'failed';
  }
}
