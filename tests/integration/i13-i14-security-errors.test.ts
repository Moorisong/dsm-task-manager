import '../support/setup-env';

import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DELETE as deleteTask, PATCH as updateTask } from '@/app/api/tasks/[id]/route';
import { PATCH as changeTaskStatus } from '@/app/api/tasks/[id]/status/route';
import { GET as listTasks, POST as createTask } from '@/app/api/tasks/route';
import { LOGIN_MAX_FAILURES } from '@/server/auth/auth.constants';
import { prisma } from '@/server/db/prisma';
import { notificationTransport } from '@/server/notifications/discord-notifier';
import { ERROR_CODE } from '@/shared/api/error-codes';
import { TASK_STATUS } from '@/shared/task/task-status';

import { kstDateFromToday } from '../support/date';
import {
  createStandardFixtures,
  createTaskFixture,
  disconnectTestDatabase,
  getTestPrisma,
  resetDatabase,
  type StandardFixtures,
} from '../support/db';
import {
  buildRequest,
  createAuthCookie,
  createRouteContext,
  hasSessionCookie,
  nextTestIp,
  rawCredentialsPost,
} from '../support/http';

const TEST_PASSWORD = 'TestPassword123!';
const FAKE_WEBHOOK = 'https://discord.example.test/api/webhooks/111111/secret-webhook-marker';
const ORIGINAL_FETCH = notificationTransport.fetch;
const ORIGINAL_WEBHOOK_URL = process.env.DISCORD_WEBHOOK_URL;

describe('I13 & I14: 보안 신뢰 경계 및 장애 처리 계약', () => {
  let fixtures: StandardFixtures;
  let adminCookie: string;
  let userBCookie: string;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await createStandardFixtures();
    adminCookie = await createAuthCookie(fixtures.adminA.username, TEST_PASSWORD, nextTestIp());
    userBCookie = await createAuthCookie(fixtures.userB.username, TEST_PASSWORD, nextTestIp());
    process.env.DISCORD_WEBHOOK_URL = FAKE_WEBHOOK;
  });

  afterEach(() => {
    notificationTransport.fetch = ORIGINAL_FETCH;
    process.env.DISCORD_WEBHOOK_URL = ORIGINAL_WEBHOOK_URL;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    notificationTransport.fetch = ORIGINAL_FETCH;
    process.env.DISCORD_WEBHOOK_URL = ORIGINAL_WEBHOOK_URL;
    await disconnectTestDatabase();
  });

  // 시나리오: I13-origin-csrf-protection
  // 검증 내용: 잘못된 Origin 또는 누락된 Origin으로 모든 변경 요청 시 403 및 DB 무변경 검증
  // 예상 결과: POST/PATCH/DELETE/status 모두 403 FORBIDDEN, no-store, DB 행 수·버전 불변
  it('I13: 잘못된 또는 누락된 Origin 변경 요청을 403으로 거부하고 DB를 변경하지 않는다', async () => {
    const db = getTestPrisma();
    const task = fixtures.tasks.pendingForB;
    const beforeCount = await db.task.count();
    const validDueDate = kstDateFromToday(7);

    for (const origin of ['https://evil.example.com', null] as const) {
      const responses = await Promise.all([
        createTask(
          buildRequest('/api/tasks', {
            method: 'POST',
            cookie: adminCookie,
            origin,
            body: {
              title: 'CSRF 차단',
              assigneeId: fixtures.userB.id,
              dueDate: validDueDate,
              requestId: randomUUID(),
            },
          }),
        ),
        updateTask(
          buildRequest(`/api/tasks/${task.id}`, {
            method: 'PATCH',
            cookie: adminCookie,
            origin,
            body: {
              title: 'CSRF 수정',
              assigneeId: fixtures.userB.id,
              dueDate: validDueDate,
              version: task.version,
            },
          }),
          createRouteContext(task.id),
        ),
        deleteTask(
          buildRequest(`/api/tasks/${task.id}`, {
            method: 'DELETE',
            cookie: adminCookie,
            origin,
            body: { version: task.version },
          }),
          createRouteContext(task.id),
        ),
        changeTaskStatus(
          buildRequest(`/api/tasks/${task.id}/status`, {
            method: 'PATCH',
            cookie: userBCookie,
            origin,
            body: { status: TASK_STATUS.IN_PROGRESS, version: task.version },
          }),
          createRouteContext(task.id),
        ),
      ]);

      for (const res of responses) {
        expect(res.status).toBe(403);
        expect(res.headers.get('Cache-Control')).toBe('no-store');
        expect(await res.json()).toMatchObject({ code: ERROR_CODE.FORBIDDEN });
      }
    }

    expect(await db.task.count()).toBe(beforeCount);
    const dbTask = await db.task.findUnique({ where: { id: task.id } });
    expect(dbTask?.version).toBe(task.version);
    expect(dbTask?.deletedAt).toBeNull();
  });

  // 시나리오: I13-xff-spoofing-blocked
  // 검증 내용: 매 시도 X-Forwarded-For 헤더를 위조해도 x-real-ip 기준 로그인 제한이 우회되지 않는지 검증
  // 예상 결과: 5회 실패 후 다른 X-Forwarded-For를 전송해도 6번째 요청에서 429 RATE_LIMITED 차단
  it('I13: X-Forwarded-For 위조로 IP 로그인 시도 제한을 우회할 수 없다', async () => {
    const fixedRealIp = nextTestIp();

    for (let attempt = 0; attempt < LOGIN_MAX_FAILURES; attempt += 1) {
      const result = await rawCredentialsPost(`xff_target_${attempt}_${Date.now()}`, 'WrongPassword!', {
        ip: fixedRealIp,
        headers: { 'x-forwarded-for': `203.0.113.${attempt + 10}` },
      });
      expect(hasSessionCookie(result.cookie)).toBe(false);
    }

    const blocked = await rawCredentialsPost(fixtures.userB.username, TEST_PASSWORD, {
      ip: fixedRealIp,
      headers: { 'x-forwarded-for': '198.51.100.250' },
    });
    expect(blocked.response.status).toBe(429);
    expect(await blocked.response.json()).toMatchObject({ code: ERROR_CODE.RATE_LIMITED });
  });

  // 시나리오: I13-tampered-fields-and-sqli
  // 검증 내용: 변조 필드(role/startedAt/completedAt/deletedAt/version/id) 거부 및 SQLi 문자열 무력화 검증
  // 예상 결과: 변조 필드 400 VALIDATION_ERROR, SQLi 로그인 실패·조회 400 및 기존 데이터 무결성 유지
  it('I13: 변조 필드는 400으로 거부하고 SQL injection 문자열로 인증·조회를 우회할 수 없다', async () => {
    const task = fixtures.tasks.pendingForB;
    const tamperedUpdate = await updateTask(
      buildRequest(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          title: '변조 시도',
          assigneeId: fixtures.userB.id,
          dueDate: kstDateFromToday(7),
          version: task.version,
          role: 'ADMIN',
          startedAt: '2026-01-01T00:00:00.000Z',
          completedAt: '2026-01-02T00:00:00.000Z',
          deletedAt: null,
        },
      }),
      createRouteContext(task.id),
    );
    expect(tamperedUpdate.status).toBe(400);
    expect(await tamperedUpdate.json()).toMatchObject({ code: ERROR_CODE.VALIDATION_ERROR });

    const sqliLogin = await rawCredentialsPost("' OR '1'='1", "' OR '1'='1", { ip: nextTestIp() });
    expect(hasSessionCookie(sqliLogin.cookie)).toBe(false);

    const sqliQuery = await listTasks(
      buildRequest(`/api/tasks?assigneeId=${encodeURIComponent("' OR '1'='1; DROP TABLE \"Task\"; --")}`, {
        cookie: adminCookie,
      }),
    );
    expect(sqliQuery.status).toBe(400);
    expect(await getTestPrisma().task.count()).toBeGreaterThanOrEqual(6);
  });

  // 시나리오: I13-no-sensitive-data-in-logs-and-I14-db-failure
  // 검증 내용: DB 실패 시 500 INTERNAL_ERROR 표준 본문·스택 미노출·no-store·로그 내 민감정보 미노출 검증
  // 예상 결과: 응답 500 및 code/message만 포함, 스택·passwordHash·세션·웹훅·메모가 응답 및 console.error에 미노출
  it('I13 & I14: DB 장애 시 500 INTERNAL_ERROR 표준 본문·no-store를 반환하고 민감정보 및 스택을 노출하지 않는다', async () => {
    const secretMemo = 'SECRET_MEMO_FOR_LOG_CHECK';
    const task = await createTaskFixture({
      assigneeId: fixtures.userB.id,
      memo: secretMemo,
      status: TASK_STATUS.IN_PROGRESS,
      startedAt: new Date('2026-12-20T09:00:00.000Z'),
    });

    const errorLogs: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errorLogs.push(args.map((arg) => String(arg)).join(' '));
    });

    const leakedMarkers = [
      fixtures.userB.passwordHash,
      adminCookie,
      FAKE_WEBHOOK,
      secretMemo,
      'SECRET_INTERNAL_STACK_TRACE',
    ];

    // 1. 조회 중 DB 오류 → 500 INTERNAL_ERROR + 스택/민감정보 미노출
    vi.spyOn(prisma.task, 'findMany').mockRejectedValueOnce(new Error(`DB down ${leakedMarkers.join(' ')}`));

    const listRes = await listTasks(buildRequest('/api/tasks', { cookie: adminCookie }));
    expect(listRes.status).toBe(500);
    expect(listRes.headers.get('Cache-Control')).toBe('no-store');
    const rawListError = await listRes.text();
    const listErrorBody = JSON.parse(rawListError) as Record<string, unknown>;
    expect(Object.keys(listErrorBody).sort()).toEqual(['code', 'message']);
    expect(listErrorBody.code).toBe(ERROR_CODE.INTERNAL_ERROR);
    expect(rawListError).not.toContain('stack');

    // 2. 등록 중 DB 오류 → 500 INTERNAL_ERROR 및 부분 저장 방지
    const beforeCreateCount = await getTestPrisma().task.count();
    vi.spyOn(prisma.task, 'create').mockRejectedValueOnce(new Error('DB write failed'));
    const failedCreateRes = await createTask(
      buildRequest('/api/tasks', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          title: '저장 실패 업무',
          assigneeId: fixtures.userB.id,
          dueDate: kstDateFromToday(7),
          requestId: randomUUID(),
        },
      }),
    );
    expect(failedCreateRes.status).toBe(500);
    expect(failedCreateRes.headers.get('Cache-Control')).toBe('no-store');
    expect(await failedCreateRes.json()).toMatchObject({ code: ERROR_CODE.INTERNAL_ERROR });
    expect(await getTestPrisma().task.count()).toBe(beforeCreateCount);

    // 3. 완료 알림 실패 로그에도 민감정보 미노출
    vi.spyOn(notificationTransport, 'fetch').mockResolvedValueOnce(new Response('fail', { status: 500 }));
    const completeRes = await changeTaskStatus(
      buildRequest(`/api/tasks/${task.id}/status`, {
        method: 'PATCH',
        cookie: userBCookie,
        body: { status: TASK_STATUS.COMPLETED, version: task.version },
      }),
      createRouteContext(task.id),
    );
    expect(completeRes.status).toBe(200);

    const combinedOutput = `${rawListError}\n${errorLogs.join('\n')}`;
    for (const marker of leakedMarkers) {
      expect(combinedOutput).not.toContain(marker);
    }
  });
});
