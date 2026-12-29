import 'server-only';

import { getCurrentUser } from '@/server/users/current-user';
import { ERROR_CODE } from '@/shared/api/error-codes';

import { AppError } from './app-error';
import { assertSameOrigin } from './origin';
import { NO_STORE_CACHE_CONTROL, toErrorResponse } from './respond';

const UNAUTHENTICATED_MESSAGE = '로그인이 필요합니다.';
const FORBIDDEN_MESSAGE = '접근 권한이 없습니다.';

export type ApiAccess = 'user' | 'admin';

export interface AuthenticatedUser {
  id: string;
  displayName: string;
  role: 'ADMIN' | 'USER';
}

export interface ApiHandlerOptions {
  access: ApiAccess;
  mutation: boolean;
  action: string;
}

export interface ApiHandlerContext<P extends Record<string, string> = Record<string, string>> {
  request: Request;
  user: AuthenticatedUser;
  requestId: string;
  params: P;
}

export type StaticApiRouteHandler = (request: Request) => Promise<Response>;
export type DynamicApiRouteHandler<P extends Record<string, string>> = (
  request: Request,
  context: { params: Promise<P> },
) => Promise<Response>;

async function executeWithApiHandler<P extends Record<string, string>>(
  options: ApiHandlerOptions,
  handler: (ctx: ApiHandlerContext<P>) => Promise<Response>,
  request: Request,
  paramsPromise?: Promise<P>,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  let params = {} as P;

  try {
    if (paramsPromise) {
      params = await paramsPromise;
    }

    if (options.mutation) {
      assertSameOrigin(request);
    }

    const user = await getCurrentUser(request);
    if (!user) {
      throw new AppError(ERROR_CODE.UNAUTHENTICATED, UNAUTHENTICATED_MESSAGE);
    }

    if (options.access === 'admin' && user.role !== 'ADMIN') {
      throw new AppError(ERROR_CODE.FORBIDDEN, FORBIDDEN_MESSAGE);
    }

    const response = await handler({ request, user, requestId, params });
    response.headers.set('Cache-Control', NO_STORE_CACHE_CONTROL);
    return response;
  } catch (err: unknown) {
    return toErrorResponse(err, {
      requestId,
      action: options.action,
      taskId: params.id,
    });
  }
}

export function withApiHandler(
  options: ApiHandlerOptions,
  handler: (ctx: ApiHandlerContext) => Promise<Response>,
): StaticApiRouteHandler {
  return (request: Request): Promise<Response> => executeWithApiHandler(options, handler, request);
}

export function withDynamicApiHandler<P extends Record<string, string>>(
  options: ApiHandlerOptions,
  handler: (ctx: ApiHandlerContext<P>) => Promise<Response>,
): DynamicApiRouteHandler<P> {
  return (request: Request, context: { params: Promise<P> }): Promise<Response> =>
    executeWithApiHandler(options, handler, request, context.params);
}
