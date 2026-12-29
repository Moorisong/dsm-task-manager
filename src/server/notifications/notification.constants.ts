import 'server-only';

export const DISCORD_TIMEOUT_MS = 3000;
export const NOTIFY_ACTION = 'NOTIFY_TASK_COMPLETED';
export const DISCORD_SENDER_USERNAME = 'DSM Task Manager';
export const DISCORD_COMPLETED_COLOR = 0x23a559;

export const NOTIFY_ERROR_CODE = {
  DISCORD_NOT_CONFIGURED: 'DISCORD_NOT_CONFIGURED',
  DISCORD_HTTP_ERROR: 'DISCORD_HTTP_ERROR',
  DISCORD_TIMEOUT: 'DISCORD_TIMEOUT',
  DISCORD_NETWORK_ERROR: 'DISCORD_NETWORK_ERROR',
} as const;

export type NotifyErrorCode = (typeof NOTIFY_ERROR_CODE)[keyof typeof NOTIFY_ERROR_CODE];

export const NOTIFICATION_MESSAGE_LABEL = {
  HEADER: '✅ 업무 완료 알림',
  TITLE: '업무명',
  ASSIGNEE: '담당자',
  COMPLETED_AT: '완료 시각 (KST)',
  ELAPSED: '소요 시간',
} as const;
