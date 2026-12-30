import '../support/setup-env';

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DELETE as deleteTask, PATCH as updateTask } from '@/app/api/tasks/[id]/route';
import { PATCH as changeTaskStatus } from '@/app/api/tasks/[id]/status/route';
import { notificationTransport } from '@/server/notifications/discord-notifier';
import { clock } from '@/server/tasks/clock';
import { ERROR_CODE } from '@/shared/api/error-codes';
import { TASK_STATUS } from '@/shared/task/task-status';

import { kstDateFromToday, toDateOnlyString } from '../support/date';
import {
  createStandardFixtures,
  disconnectTestDatabase,
  getTestPrisma,
  resetDatabase,
  type StandardFixtures,
} from '../support/db';
import { buildRequest, createAuthCookie, createRouteContext, nextTestIp } from '../support/http';

const TEST_PASSWORD = 'TestPassword123!';
const ORIGINAL_CLOCK_NOW = clock.now;
const ORIGINAL_TRANSPORT_FETCH = notificationTransport.fetch;
const ORIGINAL_WEBHOOK_URL = process.env.DISCORD_WEBHOOK_URL;

describe('I07 & I09: 상태 전이·서버 시각 및 동시 변경 경쟁', () => {
  let fixtures: StandardFixtures;
  let adminCookie: string;
  let userBCookie: string;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await createStandardFixtures();
    adminCookie = await createAuthCookie(fixtures.adminA.username, TEST_PASSWORD, nextTestIp());
    userBCookie = await createAuthCookie(fixtures.userB.username, TEST_PASSWORD, nextTestIp());
    process.env.DISCORD_WEBHOOK_URL = 'https://discord.example.test/api/webhooks/123456/test-token';
    notificationTransport.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  });

  afterEach(() => {
    clock.now = ORIGINAL_CLOCK_NOW;
    notificationTransport.fetch = ORIGINAL_TRANSPORT_FETCH;
    process.env.DISCORD_WEBHOOK_URL = ORIGINAL_WEBHOOK_URL;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    clock.now = ORIGINAL_CLOCK_NOW;
    notificationTransport.fetch = ORIGINAL_TRANSPORT_FETCH;
    process.env.DISCORD_WEBHOOK_URL = ORIGINAL_WEBHOOK_URL;
    await disconnectTestDatabase();
  });

  // 시나리오: I07-server-timestamps-and-elapsed
  // 검증 내용: clock 고정 상태에서 정방향 전이 시 startedAt/completedAt 서버 시각 기록 및 elapsedSeconds 정확성 검증
  // 예상 결과: 시작 200(startedAt=t1, completedAt=null, elapsedSeconds=null), 완료 200(completedAt=t2, elapsedSeconds=95)
  it('I07: 정방향 상태 전이 시 서버 시각과 완료 경과 초를 정확히 기록한다', async () => {
    const t1 = new Date('2026-12-29T01:00:00.000Z');
    const t2 = new Date('2026-12-29T01:01:35.000Z');
    const task = fixtures.tasks.pendingForB;

    clock.now = (): Date => t1;
    const startRes = await changeTaskStatus(
      buildRequest(`/api/tasks/${task.id}/status`, {
        method: 'PATCH',
        cookie: userBCookie,
        body: { status: TASK_STATUS.IN_PROGRESS, version: task.version },
      }),
      createRouteContext(task.id),
    );
    expect(startRes.status).toBe(200);
    const startBody = (await startRes.json()) as {
      task: {
        status: string;
        startedAt: string | null;
        completedAt: string | null;
        elapsedSeconds: number | null;
        version: number;
      };
      notification: string | null;
    };
    expect(startBody.task).toMatchObject({
      status: TASK_STATUS.IN_PROGRESS,
      startedAt: t1.toISOString(),
      completedAt: null,
      elapsedSeconds: null,
      version: 1,
    });
    expect(startBody.notification).toBeNull();

    clock.now = (): Date => t2;
    const completeRes = await changeTaskStatus(
      buildRequest(`/api/tasks/${task.id}/status`, {
        method: 'PATCH',
        cookie: userBCookie,
        body: { status: TASK_STATUS.COMPLETED, version: 1 },
      }),
      createRouteContext(task.id),
    );
    expect(completeRes.status).toBe(200);
    const completeBody = (await completeRes.json()) as {
      task: {
        status: string;
        startedAt: string | null;
        completedAt: string | null;
        elapsedSeconds: number | null;
        version: number;
      };
      notification: string | null;
    };
    expect(completeBody.task).toMatchObject({
      status: TASK_STATUS.COMPLETED,
      startedAt: t1.toISOString(),
      completedAt: t2.toISOString(),
      elapsedSeconds: 95,
      version: 2,
    });
  });

  // 시나리오: I07-invalid-transitions-conflict
  // 검증 내용: 중복·역행·건너뛰기 전이 시 409 CONFLICT 및 기존 시각·version 보존 검증
  // 예상 결과: 비허용 전이는 모두 409(스키마상 PENDING 값은 400), DB의 status/startedAt/completedAt/version 불변
  it('I07: 중복·역행·건너뛰기 상태 전이를 409로 거부하고 기존 시각과 version을 보존한다', async () => {
    const db = getTestPrisma();
    const cases = [
      { task: fixtures.tasks.pendingForB, nextStatus: TASK_STATUS.COMPLETED },
      { task: fixtures.tasks.inProgressForB, nextStatus: TASK_STATUS.IN_PROGRESS },
      { task: fixtures.tasks.completedForB, nextStatus: TASK_STATUS.IN_PROGRESS },
      { task: fixtures.tasks.completedForB, nextStatus: TASK_STATUS.COMPLETED },
    ] as const;

    for (const item of cases) {
      const res = await changeTaskStatus(
        buildRequest(`/api/tasks/${item.task.id}/status`, {
          method: 'PATCH',
          cookie: userBCookie,
          body: { status: item.nextStatus, version: item.task.version },
        }),
        createRouteContext(item.task.id),
      );
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ code: ERROR_CODE.CONFLICT });

      const dbRow = await db.task.findUnique({ where: { id: item.task.id } });
      expect(dbRow?.status).toBe(item.task.status);
      expect(dbRow?.startedAt?.getTime() ?? null).toBe(item.task.startedAt?.getTime() ?? null);
      expect(dbRow?.completedAt?.getTime() ?? null).toBe(item.task.completedAt?.getTime() ?? null);
      expect(dbRow?.version).toBe(item.task.version);
    }

    const revertToPending = await changeTaskStatus(
      buildRequest(`/api/tasks/${fixtures.tasks.inProgressForB.id}/status`, {
        method: 'PATCH',
        cookie: userBCookie,
        body: { status: TASK_STATUS.PENDING, version: fixtures.tasks.inProgressForB.version },
      }),
      createRouteContext(fixtures.tasks.inProgressForB.id),
    );
    expect(revertToPending.status).toBe(400);
    expect(await revertToPending.json()).toMatchObject({ code: ERROR_CODE.VALIDATION_ERROR });
  });

  // 시나리오: I09-concurrent-update-delete-status
  // 검증 내용: 동일 version으로 수정/삭제/상태 변경을 Promise.all 경쟁 실행 시 원자적 단일 승자 검증
  // 예상 결과: 정확히 1건만 성공(200/204), 나머지 2건은 409 또는 404, DB version은 정확히 +1
  it('I09: 동일 version 수정·삭제·상태 경쟁에서 정확히 1건만 성공하고 나머지는 409/404로 실패한다', async () => {
    const task = fixtures.tasks.pendingForB;
    const context = createRouteContext(task.id);

    const [updateRes, deleteRes, statusRes] = await Promise.all([
      updateTask(
        buildRequest(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          cookie: adminCookie,
          body: {
            title: '경쟁 수정',
            assigneeId: task.assigneeId,
            dueDate: kstDateFromToday(14),
            memo: '수정 메모',
            version: task.version,
          },
        }),
        context,
      ),
      deleteTask(
        buildRequest(`/api/tasks/${task.id}`, {
          method: 'DELETE',
          cookie: adminCookie,
          body: { version: task.version },
        }),
        context,
      ),
      changeTaskStatus(
        buildRequest(`/api/tasks/${task.id}/status`, {
          method: 'PATCH',
          cookie: userBCookie,
          body: { status: TASK_STATUS.IN_PROGRESS, version: task.version },
        }),
        context,
      ),
    ]);

    const statuses = [updateRes.status, deleteRes.status, statusRes.status];
    const winners = statuses.filter((s) => s === 200 || s === 204);
    const losers = statuses.filter((s) => s !== 200 && s !== 204);

    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(2);
    for (const status of losers) {
      expect([404, 409]).toContain(status);
    }

    const dbRow = await getTestPrisma().task.findUnique({ where: { id: task.id } });
    expect(dbRow?.version).toBe(task.version + 1);
  });

  // 시나리오: I09-concurrent-reassign-vs-status
  // 검증 내용: 관리자 재배정(userB → userC)과 기존 담당자(userB) 상태 변경 동시 경쟁 시 원자성과 권한 재검증
  // 예상 결과: 재배정 승리 시 userB는 403/상태불변, userB 승리 시 재배정은 409/담당자불변
  it('I09: 재배정과 기존 담당자 상태 변경 경쟁에서 원자성과 권한 재검증을 보장한다', async () => {
    const task = fixtures.tasks.pendingForB;
    const context = createRouteContext(task.id);

    const [reassignRes, statusRes] = await Promise.all([
      updateTask(
        buildRequest(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          cookie: adminCookie,
          body: {
            title: '재배정 제목',
            assigneeId: fixtures.userC.id,
            dueDate: toDateOnlyString(task.dueDate),
            memo: null,
            version: task.version,
          },
        }),
        context,
      ),
      changeTaskStatus(
        buildRequest(`/api/tasks/${task.id}/status`, {
          method: 'PATCH',
          cookie: userBCookie,
          body: { status: TASK_STATUS.IN_PROGRESS, version: task.version },
        }),
        context,
      ),
    ]);

    const dbRow = await getTestPrisma().task.findUnique({ where: { id: task.id } });
    expect(dbRow?.version).toBe(task.version + 1);

    if (reassignRes.status === 200) {
      expect(statusRes.status).toBe(403);
      expect(await statusRes.json()).toMatchObject({ code: ERROR_CODE.FORBIDDEN });
      expect(dbRow?.assigneeId).toBe(fixtures.userC.id);
      expect(dbRow?.status).toBe(TASK_STATUS.PENDING);
      expect(dbRow?.startedAt).toBeNull();
    } else {
      expect(reassignRes.status).toBe(409);
      expect(await reassignRes.json()).toMatchObject({ code: ERROR_CODE.CONFLICT });
      expect(statusRes.status).toBe(200);
      expect(dbRow?.assigneeId).toBe(fixtures.userB.id);
      expect(dbRow?.status).toBe(TASK_STATUS.IN_PROGRESS);
      expect(dbRow?.startedAt).not.toBeNull();
    }
  });
});
