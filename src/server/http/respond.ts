import 'server-only';

import { NextResponse } from 'next/server';

import { ERROR_CODE, HTTP_STATUS_BY_CODE, type ApiErrorBody } from '@/shared/api/error-codes';

import { AppError } from './app-error';
import { logServerError } from './logger';

export const NO_STORE_CACHE_CONTROL = 'no-store';

const DEFAULT_INTERNAL_STATUS = 500;
const INTERNAL_ERROR_MESSAGE = '일시적인 오류가 발생했습니다.';

export interface ErrorResponseContext {
  requestId: string;
  action: string;
  taskId?: string;
}

export function jsonOk<T>(data: T, status = 200): NextResponse<T> {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': NO_STORE_CACHE_CONTROL,
    },
  });
}

export function noContent(): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Cache-Control': NO_STORE_CACHE_CONTROL,
    },
  });
}

export function toErrorResponse(err: unknown, ctx: ErrorResponseContext): NextResponse<ApiErrorBody> {
  const internalStatus = HTTP_STATUS_BY_CODE.get(ERROR_CODE.INTERNAL_ERROR) ?? DEFAULT_INTERNAL_STATUS;

  if (err instanceof AppError) {
    const status = HTTP_STATUS_BY_CODE.get(err.code) ?? internalStatus;
    if (err.code === ERROR_CODE.INTERNAL_ERROR) {
      logServerError({
        requestId: ctx.requestId,
        action: ctx.action,
        taskId: ctx.taskId,
        code: err.code,
      });
    }

    const body: ApiErrorBody =
      err.fieldErrors !== undefined
        ? { code: err.code, message: err.message, fieldErrors: err.fieldErrors }
        : { code: err.code, message: err.message };

    return NextResponse.json(body, {
      status,
      headers: {
        'Cache-Control': NO_STORE_CACHE_CONTROL,
      },
    });
  }

  logServerError({
    requestId: ctx.requestId,
    action: ctx.action,
    taskId: ctx.taskId,
    code: ERROR_CODE.INTERNAL_ERROR,
  });

  return NextResponse.json(
    {
      code: ERROR_CODE.INTERNAL_ERROR,
      message: INTERNAL_ERROR_MESSAGE,
    },
    {
      status: internalStatus,
      headers: {
        'Cache-Control': NO_STORE_CACHE_CONTROL,
      },
    },
  );
}
