/**
 * Playwright E2E 공통 헬퍼.
 * - .env.test 환경변수를 강제 로드하여 테스트 PostgreSQL(dsm_test)에만 접근한다.
 * - server-only 모듈을 import하지 않고 tests/support/db.ts만 재사용한다.
 */
import { expect, type Page } from '@playwright/test';
import { TaskStatus, type Task, type User } from '@prisma/client';
import { config as loadEnv } from 'dotenv';

import { kstDateFromToday } from '../support/date';
import { createTaskFixture, createUserFixture, disconnectTestDatabase, resetDatabase } from '../support/db';

loadEnv({ path: '.env.test', override: true });

export const E2E_PASSWORD = 'TestPassword123!';

export const E2E_USERNAMES = {
  ADMIN_A: 'admin_a',
  USER_B: 'user_b',
  USER_C: 'user_c',
  USER_D: 'user_d',
} as const;

export const E2E_DISPLAY_NAMES = {
  ADMIN_A: '관리자 A',
  USER_B: '사용자 B',
  USER_C: '사용자 C',
  USER_D: '사용자 D',
} as const;

export interface E2eFixtures {
  readonly adminA: User;
  readonly userB: User;
  readonly userC: User;
  readonly userD: User;
  readonly tasks: {
    readonly pendingForB: Task;
    readonly inProgressForB: Task;
    readonly completedForB: Task;
    readonly pendingForC: Task;
    readonly inProgressForC: Task;
    readonly completedForC: Task;
  };
}

export interface ApiTaskSummary {
  id: string;
  title: string;
  assigneeId: string;
  assigneeName: string;
  dueDate: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  version: number;
}

export interface ApiTaskDetail extends ApiTaskSummary {
  memo: string | null;
  startedAt: string | null;
  completedAt: string | null;
  elapsedSeconds: number | null;
}

export interface ApiPatchResult {
  status: number;
  data: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTaskStatusValue(value: unknown): value is ApiTaskSummary['status'] {
  return value === 'PENDING' || value === 'IN_PROGRESS' || value === 'COMPLETED';
}

function isApiTaskSummary(value: unknown): value is ApiTaskSummary {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.assigneeId === 'string' &&
    typeof value.assigneeName === 'string' &&
    typeof value.dueDate === 'string' &&
    isTaskStatusValue(value.status) &&
    typeof value.version === 'number'
  );
}

export function isApiTaskDetail(value: unknown): value is ApiTaskDetail {
  if (!isApiTaskSummary(value) || !isRecord(value)) {
    return false;
  }

  return (
    (value.memo === null || typeof value.memo === 'string') &&
    (value.startedAt === null || typeof value.startedAt === 'string') &&
    (value.completedAt === null || typeof value.completedAt === 'string') &&
    (value.elapsedSeconds === null || typeof value.elapsedSeconds === 'number')
  );
}

export async function resetAndSeedE2eFixtures(): Promise<E2eFixtures> {
  await resetDatabase();

  const adminA = await createUserFixture({
    username: E2E_USERNAMES.ADMIN_A,
    displayName: E2E_DISPLAY_NAMES.ADMIN_A,
    password: E2E_PASSWORD,
    role: 'ADMIN',
  });
  const userB = await createUserFixture({
    username: E2E_USERNAMES.USER_B,
    displayName: E2E_DISPLAY_NAMES.USER_B,
    password: E2E_PASSWORD,
    role: 'USER',
  });
  const userC = await createUserFixture({
    username: E2E_USERNAMES.USER_C,
    displayName: E2E_DISPLAY_NAMES.USER_C,
    password: E2E_PASSWORD,
    role: 'USER',
  });
  const userD = await createUserFixture({
    username: E2E_USERNAMES.USER_D,
    displayName: E2E_DISPLAY_NAMES.USER_D,
    password: E2E_PASSWORD,
    role: 'USER',
  });

  const [pendingForB, inProgressForB, completedForB, pendingForC, inProgressForC, completedForC] = await Promise.all([
    createTaskFixture({
      assigneeId: userB.id,
      title: 'B 미진행',
      dueDate: kstDateFromToday(-4),
      memo: 'B 미진행 업무 메모',
      status: TaskStatus.PENDING,
    }),
    createTaskFixture({
      assigneeId: userB.id,
      title: 'B 진행중',
      dueDate: kstDateFromToday(-3),
      memo: 'B 진행중 업무 메모',
      status: TaskStatus.IN_PROGRESS,
    }),
    createTaskFixture({
      assigneeId: userB.id,
      title: 'B 완료',
      dueDate: kstDateFromToday(-2),
      memo: 'B 완료 업무 메모',
      status: TaskStatus.COMPLETED,
    }),
    createTaskFixture({
      assigneeId: userC.id,
      title: 'C 미진행',
      dueDate: kstDateFromToday(-1),
      memo: 'C 미진행 업무 메모',
      status: TaskStatus.PENDING,
    }),
    createTaskFixture({
      assigneeId: userC.id,
      title: 'C 진행중',
      dueDate: kstDateFromToday(0),
      memo: 'C 진행중 업무 메모',
      status: TaskStatus.IN_PROGRESS,
    }),
    createTaskFixture({
      assigneeId: userC.id,
      title: 'C 완료',
      dueDate: kstDateFromToday(1),
      memo: 'C 완료 업무 메모',
      status: TaskStatus.COMPLETED,
    }),
  ]);

  return {
    adminA,
    userB,
    userC,
    userD,
    tasks: {
      pendingForB,
      inProgressForB,
      completedForB,
      pendingForC,
      inProgressForC,
      completedForC,
    },
  };
}

export async function disconnectE2eDatabase(): Promise<void> {
  await disconnectTestDatabase();
}

export async function loginAs(page: Page, username: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('아이디').fill(username);
  await page.getByLabel('비밀번호').fill(password);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await page.waitForURL(/\/tasks(?:\?.*)?$/);
  await expect(page.getByRole('heading', { name: '업무 목록' })).toBeVisible();
}

export async function apiGetTasks(page: Page, assigneeId?: string): Promise<ApiTaskSummary[]> {
  const path = assigneeId ? `/api/tasks?assigneeId=${encodeURIComponent(assigneeId)}` : '/api/tasks';
  const payload: unknown = await page.evaluate(async (url: string) => {
    const response = await fetch(url, { credentials: 'same-origin' });
    if (!response.ok) {
      throw new Error(`GET ${url} failed with status ${response.status}`);
    }
    return response.json();
  }, path);

  if (!isRecord(payload) || !Array.isArray(payload.tasks) || !payload.tasks.every(isApiTaskSummary)) {
    throw new Error('GET /api/tasks 응답 형식이 올바르지 않습니다.');
  }

  return payload.tasks;
}

export async function apiPatchTask(
  page: Page,
  taskId: string,
  body: {
    title: string;
    assigneeId: string;
    dueDate: string;
    memo: string | null;
    version: number;
  },
): Promise<ApiPatchResult> {
  const result: unknown = await page.evaluate(
    async (args: { id: string; payload: typeof body }) => {
      const response = await fetch(`/api/tasks/${encodeURIComponent(args.id)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(args.payload),
      });
      const data: unknown = await response.json().catch(() => null);
      return { status: response.status, data };
    },
    { id: taskId, payload: body },
  );

  if (!isRecord(result) || typeof result.status !== 'number') {
    throw new Error('PATCH /api/tasks 응답 형식이 올바르지 않습니다.');
  }

  return { status: result.status, data: result.data };
}

export function extractTaskDetailFromResponse(data: unknown): ApiTaskDetail | null {
  if (!isRecord(data) || !isApiTaskDetail(data.task)) {
    return null;
  }

  return data.task;
}
