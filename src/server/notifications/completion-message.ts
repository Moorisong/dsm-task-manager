import { formatElapsed, formatKstDateTime } from '@/shared/time/format';

import { NOTIFICATION_MESSAGE_LABEL } from './notification.constants';

export interface CompletionNotificationPayload {
  taskId: string;
  title: string;
  assigneeName: string;
  completedAt: string;
  elapsedSeconds: number;
}

export interface DiscordCompletionMessage {
  content: string;
  allowed_mentions: {
    parse: [];
  };
}

export function buildCompletionMessage(payload: CompletionNotificationPayload): DiscordCompletionMessage {
  const lines = [
    NOTIFICATION_MESSAGE_LABEL.HEADER,
    `${NOTIFICATION_MESSAGE_LABEL.TITLE}: ${payload.title}`,
    `${NOTIFICATION_MESSAGE_LABEL.ASSIGNEE}: ${payload.assigneeName}`,
    `${NOTIFICATION_MESSAGE_LABEL.COMPLETED_AT}: ${formatKstDateTime(payload.completedAt)}`,
    `${NOTIFICATION_MESSAGE_LABEL.ELAPSED}: ${formatElapsed(payload.elapsedSeconds)}`,
  ];

  return {
    content: lines.join('\n'),
    allowed_mentions: { parse: [] },
  };
}
