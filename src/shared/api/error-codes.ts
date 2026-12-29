export const ERROR_CODE = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODE)[keyof typeof ERROR_CODE];

export const HTTP_STATUS_BY_CODE: ReadonlyMap<ErrorCode, number> = new Map<ErrorCode, number>([
  [ERROR_CODE.VALIDATION_ERROR, 400],
  [ERROR_CODE.UNAUTHENTICATED, 401],
  [ERROR_CODE.FORBIDDEN, 403],
  [ERROR_CODE.NOT_FOUND, 404],
  [ERROR_CODE.CONFLICT, 409],
  [ERROR_CODE.RATE_LIMITED, 429],
  [ERROR_CODE.INTERNAL_ERROR, 500],
]);

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  fieldErrors?: Record<string, string[]>;
}
