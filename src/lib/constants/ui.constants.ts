export const APP_NAME = 'DSM 미니 업무관리';

export const ROUTE_PATHS = {
  ROOT: '/',
  LOGIN: '/login',
  TASKS: '/tasks',
  DASHBOARD: '/dashboard',
} as const;

export const SESSION_EXPIRED_QUERY_KEY = 'reason';
export const SESSION_EXPIRED_QUERY_VALUE = 'session-expired';
export const LOGIN_SESSION_EXPIRED_PATH =
  `${ROUTE_PATHS.LOGIN}?${SESSION_EXPIRED_QUERY_KEY}=${SESSION_EXPIRED_QUERY_VALUE}` as const;

export const READ_TIMEOUT_MS = 10_000;
export const WRITE_TIMEOUT_MS = 15_000;

export type UiTaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
export type UiTaskActionStatus = 'IN_PROGRESS' | 'COMPLETED';
export type UiUserRole = 'ADMIN' | 'USER';

export interface StatusMeta {
  label: string;
  badgeClass: string;
}

export const STATUS_META: ReadonlyMap<UiTaskStatus, StatusMeta> = new Map<UiTaskStatus, StatusMeta>([
  [
    'PENDING',
    {
      label: '미진행',
      badgeClass: 'border-slate-300 bg-slate-100 text-slate-700',
    },
  ],
  [
    'IN_PROGRESS',
    {
      label: '진행중',
      badgeClass: 'border-blue-200 bg-blue-50 text-blue-700',
    },
  ],
  [
    'COMPLETED',
    {
      label: '완료',
      badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    },
  ],
]);

export const STATUS_ACTION_LABEL: ReadonlyMap<UiTaskActionStatus, string> = new Map<UiTaskActionStatus, string>([
  ['IN_PROGRESS', '진행 시작'],
  ['COMPLETED', '완료'],
]);

export const AUTH_ERROR_MESSAGES = {
  INVALID_CREDENTIALS: '아이디 또는 비밀번호를 확인해 주세요.',
  RATE_LIMITED: '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.',
  SESSION_EXPIRED: '세션이 만료되었습니다. 다시 로그인해 주세요.',
  LOGOUT_FAILED: '로그아웃에 실패했습니다. 잠시 후 다시 시도해 주세요.',
  FORBIDDEN: '해당 작업을 수행할 권한이 없습니다.',
} as const;

export const API_ERROR_MESSAGES = {
  VALIDATION: '입력값을 확인해 주세요.',
  UNAUTHENTICATED: AUTH_ERROR_MESSAGES.SESSION_EXPIRED,
  FORBIDDEN: AUTH_ERROR_MESSAGES.FORBIDDEN,
  NOT_FOUND: '요청한 항목을 찾을 수 없습니다.',
  CONFLICT: '다른 사용자가 먼저 변경했습니다. 최신 내용을 확인해 주세요.',
  RATE_LIMITED: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
  TIMEOUT: '요청 시간이 초과되었습니다. 상태를 확인한 뒤 다시 시도해 주세요.',
  NETWORK: '네트워크 오류가 발생했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.',
  INTERNAL: '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
} as const;

export const TASK_MESSAGES = {
  EMPTY_LIST: '등록된 업무가 없습니다.',
  EMPTY_FILTERED_LIST: '해당 담당자의 업무가 없습니다.',
  NOT_FOUND: '삭제되었거나 존재하지 않는 업무입니다.',
  STATUS_CONFLICT: '다른 사용자가 먼저 변경했습니다. 최신 내용을 다시 불러옵니다.',
  STATUS_FORBIDDEN: '상태 변경 권한이 변경되었습니다. 최신 내용을 다시 불러옵니다.',
  STATUS_UNCONFIRMED: '상태 확인을 위해 최신 내용을 다시 조회해 주세요.',
  NOTIFICATION_FAILED: '업무는 완료되었으나 Discord 알림 전송에 실패했습니다.',
  CREATE_SUCCESS: '업무가 등록되었습니다.',
  UPDATE_SUCCESS: '업무가 수정되었습니다.',
  DELETE_SUCCESS: '업무가 삭제되었습니다.',
  DELETE_NOT_FOUND: '이미 삭제되었거나 존재하지 않는 업무입니다.',
  DELETE_CONFLICT: '다른 사용자가 업무를 수정했습니다. 목록을 새로고침한 뒤 다시 시도해 주세요.',
  CREATE_CONFLICT: '요청 식별자 충돌이 발생했습니다. 목록을 확인한 뒤 필요하면 새로 등록해 주세요.',
  EDIT_UNCONFIRMED: '저장 여부를 확인하기 위해 먼저 최신 상태를 확인해 주세요.',
  RELOAD_FAILED: '저장은 완료되었으나 최신 목록을 불러오지 못했습니다. 새로고침해 주세요.',
  DASHBOARD_BASIS_NOTICE: '현재 담당자 기준으로 집계됩니다.',
} as const;
