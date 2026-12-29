import { formatElapsed, formatKstDateTime } from '@/shared/time/format';

import { DISCORD_COMPLETED_COLOR, DISCORD_SENDER_USERNAME, NOTIFICATION_MESSAGE_LABEL } from './notification.constants';

export interface CompletionNotificationPayload {
  taskId: string;
  title: string;
  assigneeName: string;
  completedAt: string;
  elapsedSeconds: number;
}

export interface DiscordEmbed {
  title: string;
  description: string;
  color: number;
}

export interface DiscordCompletionMessage {
  username: string;
  embeds: DiscordEmbed[];
  allowed_mentions: {
    parse: [];
  };
}

function escapeDiscordMarkdown(value: string): string {
  return value.replace(/[\\*_`~|>[\]()#]/g, '\\$&');
}

export function buildCompletionMessage(payload: CompletionNotificationPayload): DiscordCompletionMessage {
  const sections = [
    `**${NOTIFICATION_MESSAGE_LABEL.TITLE}**\n${escapeDiscordMarkdown(payload.title)}`,
    `**${NOTIFICATION_MESSAGE_LABEL.ASSIGNEE}**\n${escapeDiscordMarkdown(payload.assigneeName)}`,
    `**${NOTIFICATION_MESSAGE_LABEL.COMPLETED_AT}**\n${formatKstDateTime(payload.completedAt)}`,
    `**${NOTIFICATION_MESSAGE_LABEL.ELAPSED}**\n${formatElapsed(payload.elapsedSeconds)}`,
  ];

  return {
    username: DISCORD_SENDER_USERNAME,
    embeds: [
      {
        title: NOTIFICATION_MESSAGE_LABEL.HEADER,
        description: sections.join('\n\n'),
        color: DISCORD_COMPLETED_COLOR,
      },
    ],
    allowed_mentions: { parse: [] },
  };
}
