import axios from 'axios';

import { API_ERROR_MESSAGES } from '@/lib/constants/ui.constants';

export type ApiFieldErrors = Record<string, string[]>;

export interface NormalizedApiError {
  status: number | null;
  code: string;
  message: string;
  fieldErrors?: ApiFieldErrors;
  isNetworkError: boolean;
  isTimeout: boolean;
}

const TIMEOUT_ERROR_CODES = new Set(['ECONNABORTED', 'ETIMEDOUT']);

const DEFAULT_MESSAGE_BY_STATUS: ReadonlyMap<number, string> = new Map<number, string>([
  [400, API_ERROR_MESSAGES.VALIDATION],
  [401, API_ERROR_MESSAGES.UNAUTHENTICATED],
  [403, API_ERROR_MESSAGES.FORBIDDEN],
  [404, API_ERROR_MESSAGES.NOT_FOUND],
  [409, API_ERROR_MESSAGES.CONFLICT],
  [429, API_ERROR_MESSAGES.RATE_LIMITED],
  [500, API_ERROR_MESSAGES.INTERNAL],
]);

const DEFAULT_CODE_BY_STATUS: ReadonlyMap<number, string> = new Map<number, string>([
  [400, 'VALIDATION_ERROR'],
  [401, 'UNAUTHENTICATED'],
  [403, 'FORBIDDEN'],
  [404, 'NOT_FOUND'],
  [409, 'CONFLICT'],
  [429, 'RATE_LIMITED'],
  [500, 'INTERNAL_ERROR'],
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function parseFieldErrors(raw: unknown): ApiFieldErrors | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }

  const parsed: ApiFieldErrors = {};
  let hasEntry = false;

  for (const [key, value] of Object.entries(raw)) {
    if (isStringArray(value)) {
      parsed[key] = value;
      hasEntry = true;
    }
  }

  return hasEntry ? parsed : undefined;
}

export function isCanceledError(err: unknown): boolean {
  if (axios.isCancel(err)) {
    return true;
  }

  if (err instanceof DOMException && err.name === 'AbortError') {
    return true;
  }

  return isRecord(err) && (err.code === 'ERR_CANCELED' || err.name === 'CanceledError');
}

export function parseApiError(err: unknown): NormalizedApiError {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status ?? null;
    const isTimeout = Boolean(
      (err.code && TIMEOUT_ERROR_CODES.has(err.code)) || err.message.toLowerCase().includes('timeout'),
    );

    if (status === null) {
      return {
        status: null,
        code: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: isTimeout ? API_ERROR_MESSAGES.TIMEOUT : API_ERROR_MESSAGES.NETWORK,
        isNetworkError: !isTimeout,
        isTimeout,
      };
    }

    const data: unknown = err.response?.data;
    const fallbackCode = DEFAULT_CODE_BY_STATUS.get(status) ?? 'INTERNAL_ERROR';
    const fallbackMessage = DEFAULT_MESSAGE_BY_STATUS.get(status) ?? API_ERROR_MESSAGES.INTERNAL;

    if (isRecord(data)) {
      const code = typeof data.code === 'string' && data.code.length > 0 ? data.code : fallbackCode;
      const isServerError = status >= 500;
      const message =
        !isServerError && typeof data.message === 'string' && data.message.trim().length > 0
          ? data.message
          : fallbackMessage;
      const fieldErrors = parseFieldErrors(data.fieldErrors);

      return {
        status,
        code,
        message,
        ...(fieldErrors ? { fieldErrors } : {}),
        isNetworkError: false,
        isTimeout: false,
      };
    }

    return {
      status,
      code: fallbackCode,
      message: fallbackMessage,
      isNetworkError: false,
      isTimeout: false,
    };
  }

  return {
    status: null,
    code: 'INTERNAL_ERROR',
    message: API_ERROR_MESSAGES.INTERNAL,
    isNetworkError: false,
    isTimeout: false,
  };
}
