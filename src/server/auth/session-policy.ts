import 'server-only';

import { SESSION_MAX_AGE_SECONDS } from './auth.constants';

export function isLoginExpired(loginAtSec: number, nowSec: number): boolean {
  if (!Number.isFinite(loginAtSec) || !Number.isFinite(nowSec)) {
    return true;
  }

  return nowSec - loginAtSec >= SESSION_MAX_AGE_SECONDS;
}
