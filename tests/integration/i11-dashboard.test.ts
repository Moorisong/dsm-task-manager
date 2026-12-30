import '../support/setup-env';

import { TaskStatus } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as getDashboard } from '@/app/api/dashboard/route';
import { PATCH as updateTask } from '@/app/api/tasks/[id]/route';
import type { DashboardResponse } from '@/shared/dashboard/dashboard.types';

import { toDateOnlyString } from '../support/date';
import {
  createStandardFixtures,
  createTaskFixture,
  disconnectTestDatabase,
  resetDatabase,
  type StandardFixtures,
} from '../support/db';
import { buildRequest, createAuthCookie, createRouteContext, nextTestIp } from '../support/http';

const TEST_PASSWORD = 'TestPassword123!';

describe('I11: 담당자별 업무 집계 대시보드', () => {
  let fixtures: StandardFixtures;
  let adminCookie: string;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await createStandardFixtures();
    adminCookie = await createAuthCookie(fixtures.adminA.username, TEST_PASSWORD, nextTestIp());
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  // 시나리오: I11-dashboard-totals-and-zero-user
  // 검증 내용: 담당자별 상태·잔여 건수 정확성, 업무 없는 사용자 D 모든 지표 0, 삭제 업무 제외 검증
  // 예상 결과: B/C 각각 (total 3, pending 1, inProgress 1, completed 1, remaining 2), D/adminA 모두 0, 삭제 업무 미반영
  it('I11: 현재 담당자별 상태·잔여 건수를 정확히 집계하고 업무 없는 D는 0, 삭제 업무는 제외한다', async () => {
    await createTaskFixture({
      assigneeId: fixtures.userD.id,
      title: 'D의 삭제된 업무',
      status: TaskStatus.PENDING,
      deletedAt: new Date('2026-12-10T00:00:00.000Z'),
    });

    const res = await getDashboard(buildRequest('/api/dashboard', { cookie: adminCookie }));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = (await res.json()) as DashboardResponse;

    expect(body.totals).toEqual({
      total: 6,
      pending: 2,
      inProgress: 2,
      completed: 2,
      remaining: 4,
    });

    const byId = new Map(body.assignees.map((entry) => [entry.assigneeId, entry]));
    expect(byId.get(fixtures.userB.id)).toMatchObject({
      total: 3,
      pending: 1,
      inProgress: 1,
      completed: 1,
      remaining: 2,
    });
    expect(byId.get(fixtures.userC.id)).toMatchObject({
      total: 3,
      pending: 1,
      inProgress: 1,
      completed: 1,
      remaining: 2,
    });
    expect(byId.get(fixtures.userD.id)).toMatchObject({
      total: 0,
      pending: 0,
      inProgress: 0,
      completed: 0,
      remaining: 0,
    });
    expect(byId.get(fixtures.adminA.id)).toMatchObject({
      total: 0,
      pending: 0,
      inProgress: 0,
      completed: 0,
      remaining: 0,
    });
  });

  // 시나리오: I11-reassign-conserves-totals
  // 검증 내용: 재배정(userB → userD) 전후 팀 전체 총합 보존 및 담당자별 집계 이동 검증
  // 예상 결과: 재배정 후 totals 불변, userB total/pending/remaining -1, userD total/pending/remaining +1
  it('I11: 업무 재배정 전후 팀 총합은 보존되고 집계는 새 담당자로 즉시 이동한다', async () => {
    const beforeRes = await getDashboard(buildRequest('/api/dashboard', { cookie: adminCookie }));
    const before = (await beforeRes.json()) as DashboardResponse;

    const target = fixtures.tasks.pendingForB;
    const reassignRes = await updateTask(
      buildRequest(`/api/tasks/${target.id}`, {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          title: target.title,
          assigneeId: fixtures.userD.id,
          dueDate: toDateOnlyString(target.dueDate),
          memo: null,
          version: target.version,
        },
      }),
      createRouteContext(target.id),
    );
    expect(reassignRes.status).toBe(200);

    const afterRes = await getDashboard(buildRequest('/api/dashboard', { cookie: adminCookie }));
    const after = (await afterRes.json()) as DashboardResponse;

    expect(after.totals).toEqual(before.totals);

    const afterById = new Map(after.assignees.map((entry) => [entry.assigneeId, entry]));
    expect(afterById.get(fixtures.userB.id)).toMatchObject({
      total: 2,
      pending: 0,
      inProgress: 1,
      completed: 1,
      remaining: 1,
    });
    expect(afterById.get(fixtures.userD.id)).toMatchObject({
      total: 1,
      pending: 1,
      inProgress: 0,
      completed: 0,
      remaining: 1,
    });
  });
});
