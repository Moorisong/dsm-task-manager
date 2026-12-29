import 'server-only';

import { LOGIN_BLOCK_MS, LOGIN_MAX_FAILURES, LOGIN_WINDOW_MS } from './auth.constants';

interface RateLimitEntry {
  failures: number;
  windowStart: number;
  blockedUntil: number | null;
  inFlight: number;
}

export interface AttemptReservation {
  fail: () => void;
  succeed: () => void;
  release: () => void;
}

export interface LoginRateLimiterOptions {
  now?: () => number;
}

export interface LoginRateLimiter {
  isBlocked: (username: string, ip: string) => boolean;
  recordFailure: (username: string, ip: string) => void;
  recordSuccess: (username: string) => void;
  reserveAttempt: (username: string, ip: string) => AttemptReservation | null;
  sweepExpired: () => void;
  getEntryCount: () => number;
}

function getAccountKey(username: string): string {
  return `account:${username}`;
}

function getIpKey(ip: string): string {
  return `ip:${ip}`;
}

export function createLoginRateLimiter(options: LoginRateLimiterOptions = {}): LoginRateLimiter {
  const now = options.now ?? ((): number => Date.now());
  const entries = new Map<string, RateLimitEntry>();

  const sweepExpired = (): void => {
    const currentTime = now();

    for (const [key, entry] of entries) {
      if (entry.blockedUntil !== null) {
        if (entry.blockedUntil <= currentTime) {
          if (entry.inFlight === 0) {
            entries.delete(key);
          } else {
            entry.failures = 0;
            entry.windowStart = currentTime;
            entry.blockedUntil = null;
          }
        }
        continue;
      }

      if (currentTime - entry.windowStart > LOGIN_WINDOW_MS) {
        if (entry.inFlight === 0) {
          entries.delete(key);
        } else {
          entry.failures = 0;
          entry.windowStart = currentTime;
        }
      }
    }
  };

  const isKeyBlockedOrFull = (key: string, currentTime: number): boolean => {
    const entry = entries.get(key);
    if (!entry) {
      return false;
    }

    if (entry.blockedUntil !== null && entry.blockedUntil > currentTime) {
      return true;
    }

    return entry.failures + entry.inFlight >= LOGIN_MAX_FAILURES;
  };

  const incrementFailureForKey = (key: string, currentTime: number): void => {
    const entry = entries.get(key);
    if (!entry) {
      entries.set(key, {
        failures: 1,
        windowStart: currentTime,
        blockedUntil: null,
        inFlight: 0,
      });
      return;
    }

    if (entry.blockedUntil !== null && entry.blockedUntil > currentTime) {
      return;
    }

    if (currentTime - entry.windowStart > LOGIN_WINDOW_MS) {
      entry.failures = 0;
      entry.windowStart = currentTime;
      entry.blockedUntil = null;
    }

    entry.failures += 1;
    if (entry.failures >= LOGIN_MAX_FAILURES) {
      entry.blockedUntil = currentTime + LOGIN_BLOCK_MS;
    }
  };

  const incrementInFlight = (key: string, currentTime: number): void => {
    const entry = entries.get(key);
    if (!entry) {
      entries.set(key, {
        failures: 0,
        windowStart: currentTime,
        blockedUntil: null,
        inFlight: 1,
      });
      return;
    }

    entry.inFlight += 1;
  };

  const decrementInFlight = (key: string): void => {
    const entry = entries.get(key);
    if (!entry) {
      return;
    }

    entry.inFlight = Math.max(0, entry.inFlight - 1);
    if (entry.inFlight === 0 && entry.failures === 0 && entry.blockedUntil === null) {
      entries.delete(key);
    }
  };

  const isBlocked = (username: string, ip: string): boolean => {
    sweepExpired();
    const currentTime = now();
    return isKeyBlockedOrFull(getAccountKey(username), currentTime) || isKeyBlockedOrFull(getIpKey(ip), currentTime);
  };

  const recordFailure = (username: string, ip: string): void => {
    sweepExpired();
    const currentTime = now();
    incrementFailureForKey(getAccountKey(username), currentTime);
    incrementFailureForKey(getIpKey(ip), currentTime);
  };

  const recordSuccess = (username: string): void => {
    sweepExpired();
    const currentTime = now();
    const accountKey = getAccountKey(username);
    const entry = entries.get(accountKey);
    if (!entry) {
      return;
    }

    if (entry.inFlight > 0) {
      entry.failures = 0;
      entry.windowStart = currentTime;
      entry.blockedUntil = null;
      return;
    }

    entries.delete(accountKey);
  };

  const reserveAttempt = (username: string, ip: string): AttemptReservation | null => {
    sweepExpired();
    const currentTime = now();
    const accountKey = getAccountKey(username);
    const ipKey = getIpKey(ip);

    if (isKeyBlockedOrFull(accountKey, currentTime) || isKeyBlockedOrFull(ipKey, currentTime)) {
      return null;
    }

    incrementInFlight(accountKey, currentTime);
    incrementInFlight(ipKey, currentTime);

    let settled = false;

    const releaseInFlight = (): void => {
      decrementInFlight(accountKey);
      decrementInFlight(ipKey);
    };

    return {
      fail: (): void => {
        if (settled) {
          return;
        }
        settled = true;
        recordFailure(username, ip);
        releaseInFlight();
      },
      succeed: (): void => {
        if (settled) {
          return;
        }
        settled = true;
        recordSuccess(username);
        releaseInFlight();
      },
      release: (): void => {
        if (settled) {
          return;
        }
        settled = true;
        releaseInFlight();
      },
    };
  };

  const getEntryCount = (): number => {
    sweepExpired();
    return entries.size;
  };

  return {
    isBlocked,
    recordFailure,
    recordSuccess,
    reserveAttempt,
    sweepExpired,
    getEntryCount,
  };
}

const globalForRateLimiter = globalThis as unknown as {
  loginRateLimiter: LoginRateLimiter | undefined;
};

export const loginRateLimiter: LoginRateLimiter = globalForRateLimiter.loginRateLimiter ?? createLoginRateLimiter();

globalForRateLimiter.loginRateLimiter = loginRateLimiter;
