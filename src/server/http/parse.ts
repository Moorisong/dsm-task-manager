import 'server-only';

import { z, type ZodError, type ZodTypeAny } from 'zod';

import { ERROR_CODE } from '@/shared/api/error-codes';

import { AppError } from './app-error';

const INVALID_JSON_MESSAGE = '올바른 JSON 요청 본문이 아닙니다.';
const VALIDATION_ERROR_MESSAGE = '입력값을 확인해 주세요.';
const UNRECOGNIZED_KEY_MESSAGE = '허용되지 않은 필드입니다.';
const DUPLICATE_QUERY_KEY_MESSAGE = '중복된 쿼리 파라미터입니다.';

function appendFieldError(target: Record<string, string[]>, key: string, message: string): void {
  const existing = Object.prototype.hasOwnProperty.call(target, key) ? (target[key] ?? []) : [];
  existing.push(message);
  Object.defineProperty(target, key, {
    value: existing,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function buildFieldErrors(error: ZodError): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  const flattened = error.flatten().fieldErrors;

  for (const [key, messages] of Object.entries(flattened)) {
    if (!messages || messages.length === 0) {
      continue;
    }

    Object.defineProperty(result, key, {
      value: [...messages],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }

  for (const issue of error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) {
        appendFieldError(result, key, UNRECOGNIZED_KEY_MESSAGE);
      }
    }
  }

  return result;
}

export async function parseJsonBody<TSchema extends ZodTypeAny>(
  request: Request,
  schema: TSchema,
): Promise<z.output<TSchema>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new AppError(ERROR_CODE.VALIDATION_ERROR, INVALID_JSON_MESSAGE);
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(ERROR_CODE.VALIDATION_ERROR, VALIDATION_ERROR_MESSAGE, buildFieldErrors(parsed.error));
  }

  return parsed.data;
}

export function parseQuery<TSchema extends ZodTypeAny>(url: string | URL, schema: TSchema): z.output<TSchema> {
  const parsedUrl = url instanceof URL ? url : new URL(url);
  const raw: Record<string, string> = {};

  for (const [key, value] of parsedUrl.searchParams.entries()) {
    if (Object.prototype.hasOwnProperty.call(raw, key)) {
      const fieldErrors: Record<string, string[]> = {};
      appendFieldError(fieldErrors, key, DUPLICATE_QUERY_KEY_MESSAGE);
      throw new AppError(ERROR_CODE.VALIDATION_ERROR, VALIDATION_ERROR_MESSAGE, fieldErrors);
    }

    Object.defineProperty(raw, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(ERROR_CODE.VALIDATION_ERROR, VALIDATION_ERROR_MESSAGE, buildFieldErrors(parsed.error));
  }

  return parsed.data;
}
