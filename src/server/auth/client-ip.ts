import 'server-only';

import { CLIENT_IP_HEADER, UNKNOWN_CLIENT_IP } from './auth.constants';

export function getClientIp(headers: Headers): string {
  const value = headers.get(CLIENT_IP_HEADER)?.trim();
  if (!value) {
    return UNKNOWN_CLIENT_IP;
  }

  return value;
}
