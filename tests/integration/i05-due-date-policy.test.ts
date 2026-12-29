import '../support/setup-env';

import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { PATCH as updateTask } from '@/app/api/tasks/[id]/route';
import { PATCH as changeTaskStatus } from '@/app/api/tasks/[id]/status/route';
import { clock } from '@/server/tasks/clock';
import { ERROR_CODE } from '@/shared/api/error-codes';
import { PAST_DUE_DATE_MESSAGE } from '@/shared/task/task.schemas';
import { TASK_STATUS } from '@/shared/task/task-status';

import {
  createStandardFixtures,
  createTaskFixture,
  disconnectTestDatabase,
  getTestPrisma,
  resetDatabase,
  type StandardFixtures,
} from '../support/db';
import { buildRequest, createAuthCookie, createRouteContext, nextTestIp } from '../support/http';

const TEST_PASSWORD = 'TestPassword123!';

describe('I05: 마감일 수정 정책 (KST 오늘 기준)', () => {
  const originalClockNow = clock.now;
  let fixtures: StandardFixtures;
  let adminCookie: string;
  let userBCookie: string;

  beforeEach(async () => {
    clock.now = (): Date => new Date('2026-12-29T00:00:00.000Z');
    await resetDatabase();
    fixtures = await createStandardFixtures();
    adminCookie = await createAuthCookie(fixtures.adminA.username, TEST_PASSWORD, nextTestIp());
    userBCookie = await createAuthCookie(fixtures.userB.username, TEST_PASSWORD, nextTestIp());
  });

  afterAll(async () => {
    clock.now = originalClockNow;
    await disconnectTestDatabase();
  });

  // 시나리오: I05-due-date-reject-past-change
  // 검증 내용: 미래 업무→과거 변경 및 만료 업무→다른 과거 날짜 변경 차단
  // 예상 결과: 두 요청 모두 400 VALIDATION_ERROR(fieldErrors.dueDate) 및 DB 값·version 불변
  it('I05: 현재/미래 업무를 과거로 변경하거나 만료 업무를 다른 과거 날짜로 변경하면 400을 반환한다', async () => {
    const futureTask = await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: '미래 마감 업무',
      dueDate: '2026-12-31',
    });
    const overdueTask = await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: '만료 마감 업무',
      dueDate: '2026-12-20',
    });

    const futureToPastRes = await updateTask(
      buildRequest(`/api/tasks/${futureTask.id}`, {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          title: futureTask.title,
          assigneeId: futureTask.assigneeId,
          dueDate: '2026-12-28',
          memo: null,
          version: futureTask.version,
        },
      }),
      createRouteContext(futureTask.id),
    );
    expect(futureToPastRes.status).toBe(400);
    expect(await futureToPastRes.json()).toMatchObject({
      code: ERROR_CODE.VALIDATION_ERROR,
      fieldErrors: { dueDate: [PAST_DUE_DATE_MESSAGE] },
    });

    const overdueToOtherPastRes = await updateTask(
      buildRequest(`/api/tasks/${overdueTask.id}`, {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          title: overdueTask.title,
          assigneeId: overdueTask.assigneeId,
          dueDate: '2026-12-21',
          memo: null,
          version: overdueTask.version,
        },
      }),
      createRouteContext(overdueTask.id),
    );
    expect(overdueToOtherPastRes.status).toBe(400);
    expect(await overdueToOtherPastRes.json()).toMatchObject({
      code: ERROR_CODE.VALIDATION_ERROR,
      fieldErrors: { dueDate: [PAST_DUE_DATE_MESSAGE] },
    });

    const db = getTestPrisma();
    expect((await db.task.findUnique({ where: { id: futureTask.id } }))?.version).toBe(0);
    expect((await db.task.findUnique({ where: { id: overdueTask.id } }))?.version).toBe(0);
  });

  // 시나리오: I05-due-date-keep-overdue-and-advance
  // 검증 내용: 만료 업무의 기존 날짜 유지+정보 수정, 오늘/미래로 변경, 상태 변경 허용
  // 예상 결과: 모두 200 정상 저장 및 상태·권한 정책 유지
  it('I05: 만료 업무는 기존 날짜 유지 수정, 오늘/미래로 변경, 상태 변경이 모두 200으로 허용된다', async () => {
    const overdueTask = await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: '기존 만료 업무',
      dueDate: '2026-12-20',
      memo: '초기 메모',
    });

    const keepDateRes = await updateTask(
      buildRequest(`/api/tasks/${overdueTask.id}`, {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          title: '만료 업무 제목 수정',
          assigneeId: fixtures.userB.id,
          dueDate: '2026-12-20',
          memo: '수정 메모',
          version: overdueTask.version,
        },
      }),
      createRouteContext(overdueTask.id),
    );
    expect(keepDateRes.status).toBe(200);
    const kept = (await keepDateRes.json()) as { task: { version: number; dueDate: string; title: string } };
    expect(kept.task).toMatchObject({ title: '만료 업무 제목 수정', dueDate: '2026-12-20', version: 1 });

    const statusRes = await changeTaskStatus(
      buildRequest(`/api/tasks/${overdueTask.id}/status`, {
        method: 'PATCH',
        cookie: userBCookie,
        body: { status: TASK_STATUS.IN_PROGRESS, version: kept.task.version },
      }),
      createRouteContext(overdueTask.id),
    );
    expect(statusRes.status).toBe(200);
    const progressed = (await statusRes.json()) as { task: { version: number; status: string } };
    expect(progressed.task).toMatchObject({ status: TASK_STATUS.IN_PROGRESS, version: 2 });

    const advanceDateRes = await updateTask(
      buildRequest(`/api/tasks/${overdueTask.id}`, {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          title: '만료 업무 오늘로 변경',
          assigneeId: fixtures.userC.id,
          dueDate: '2026-12-29',
          memo: '재배정 메모',
          version: progressed.task.version,
        },
      }),
      createRouteContext(overdueTask.id),
    );
    expect(advanceDateRes.status).toBe(200);
    const advanced = (await advanceDateRes.json()) as {
      task: { dueDate: string; assigneeId: string; version: number };
    };
    expect(advanced.task).toMatchObject({ dueDate: '2026-12-29', assigneeId: fixtures.userC.id, version: 3 });
  });
});
