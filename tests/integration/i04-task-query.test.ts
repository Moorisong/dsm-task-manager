import '../support/setup-env';

import { randomUUID } from 'node:crypto';

import { TaskStatus } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as getTask } from '@/app/api/tasks/[id]/route';
import { GET as listTasks } from '@/app/api/tasks/route';
import { ERROR_CODE } from '@/shared/api/error-codes';

import {
  createStandardFixtures,
  createTaskFixture,
  disconnectTestDatabase,
  resetDatabase,
  type StandardFixtures,
} from '../support/db';
import { buildRequest, createAuthCookie, createRouteContext, nextTestIp } from '../support/http';

const TEST_PASSWORD = 'TestPassword123!';
const EXPECTED_SUMMARY_KEYS = ['assigneeId', 'assigneeName', 'dueDate', 'id', 'status', 'title', 'version'];
const EXPECTED_DETAIL_KEYS = [
  'assigneeId',
  'assigneeName',
  'completedAt',
  'dueDate',
  'elapsedSeconds',
  'id',
  'memo',
  'startedAt',
  'status',
  'title',
  'version',
];

describe('I04: 업무 목록 및 상세 조회', () => {
  let fixtures: StandardFixtures;
  let userCookie: string;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await createStandardFixtures();
    userCookie = await createAuthCookie(fixtures.userB.username, TEST_PASSWORD, nextTestIp());
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  // 시나리오: I04-list-filter-and-sort
  // 검증 내용: 전체/담당자 필터 결과 일치, 마감일→ID 오름차순 정렬(동일 마감일 다건), 업무 없는 D 필터 빈 배열 200 검증
  // 예상 결과: 삭제 업무 제외, 정렬 순서 정확, userD 조회 시 200 및 [] 반환
  it('I04: 전체/담당자 필터와 마감일→ID 정렬을 지키고 업무 없는 담당자는 빈 배열 200을 반환한다', async () => {
    const sameDueDate = '2026-12-20';
    const extra1 = await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: '동일 마감일 1',
      dueDate: sameDueDate,
      status: TaskStatus.PENDING,
    });
    const extra2 = await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: '동일 마감일 2',
      dueDate: sameDueDate,
      status: TaskStatus.PENDING,
    });
    const deletedTask = await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: '삭제된 업무',
      dueDate: '2026-12-01',
      deletedAt: new Date('2026-12-10T00:00:00.000Z'),
    });

    const allRes = await listTasks(buildRequest('/api/tasks', { cookie: userCookie }));
    expect(allRes.status).toBe(200);
    const allBody = (await allRes.json()) as { tasks: Array<{ id: string; dueDate: string; assigneeId: string }> };

    expect(allBody.tasks.map((t) => t.id)).not.toContain(deletedTask.id);
    expect(allBody.tasks).toHaveLength(8);

    const expectedSameDayIds = [extra1.id, extra2.id].sort((a, b) => a.localeCompare(b));
    expect(allBody.tasks.slice(0, 2).map((t) => t.id)).toEqual(expectedSameDayIds);

    for (let index = 1; index < allBody.tasks.length; index += 1) {
      const prev = allBody.tasks[index - 1];
      const curr = allBody.tasks[index];
      if (!prev || !curr) {
        continue;
      }
      const dueCmp = prev.dueDate.localeCompare(curr.dueDate);
      if (dueCmp === 0) {
        expect(prev.id.localeCompare(curr.id)).toBeLessThanOrEqual(0);
      } else {
        expect(dueCmp).toBeLessThan(0);
      }
    }

    const filterBRes = await listTasks(
      buildRequest(`/api/tasks?assigneeId=${fixtures.userB.id}`, { cookie: userCookie }),
    );
    expect(filterBRes.status).toBe(200);
    const filterBBody = (await filterBRes.json()) as { tasks: Array<{ assigneeId: string }> };
    expect(filterBBody.tasks).toHaveLength(5);
    expect(filterBBody.tasks.every((t) => t.assigneeId === fixtures.userB.id)).toBe(true);

    const filterDRes = await listTasks(
      buildRequest(`/api/tasks?assigneeId=${fixtures.userD.id}`, { cookie: userCookie }),
    );
    expect(filterDRes.status).toBe(200);
    const filterDBody = (await filterDRes.json()) as { tasks: unknown[] };
    expect(filterDBody.tasks).toEqual([]);
  });

  // 시나리오: I04-invalid-uuid-and-not-found
  // 검증 내용: 잘못된 UUID 쿼리/경로 400, 없는 ID 및 삭제된 업무 상세 조회 404 검증
  // 예상 결과: 잘못된 UUID는 400 VALIDATION_ERROR, 미존재·삭제 업무는 404 NOT_FOUND
  it('I04: 잘못된 UUID는 400, 없는 업무 및 삭제 업무는 404를 반환한다', async () => {
    const deletedTask = await createTaskFixture({
      assigneeId: fixtures.userB.id,
      deletedAt: new Date('2026-12-10T00:00:00.000Z'),
    });

    const invalidQueryRes = await listTasks(buildRequest('/api/tasks?assigneeId=not-a-uuid', { cookie: userCookie }));
    expect(invalidQueryRes.status).toBe(400);
    expect(await invalidQueryRes.json()).toMatchObject({ code: ERROR_CODE.VALIDATION_ERROR });

    const invalidPathRes = await getTask(
      buildRequest('/api/tasks/not-a-uuid', { cookie: userCookie }),
      createRouteContext('not-a-uuid'),
    );
    expect(invalidPathRes.status).toBe(400);
    expect(await invalidPathRes.json()).toMatchObject({ code: ERROR_CODE.VALIDATION_ERROR });

    const missingId = randomUUID();
    const missingRes = await getTask(
      buildRequest(`/api/tasks/${missingId}`, { cookie: userCookie }),
      createRouteContext(missingId),
    );
    expect(missingRes.status).toBe(404);
    expect(await missingRes.json()).toMatchObject({ code: ERROR_CODE.NOT_FOUND });

    const deletedRes = await getTask(
      buildRequest(`/api/tasks/${deletedTask.id}`, { cookie: userCookie }),
      createRouteContext(deletedTask.id),
    );
    expect(deletedRes.status).toBe(404);
    expect(await deletedRes.json()).toMatchObject({ code: ERROR_CODE.NOT_FOUND });
  });

  // 시나리오: I04-dto-contract-exact-keys
  // 검증 내용: TaskSummary 및 TaskDetail 응답이 정확한 키만 포함하고 민감/내부 필드를 제외하는지 검증
  // 예상 결과: 허용된 키 목록과 정확히 일치하며 requestId/deletedAt/passwordHash 미포함
  it('I04: TaskSummary와 TaskDetail DTO는 정확한 키만 포함하고 민감 필드를 제외한다', async () => {
    const listRes = await listTasks(buildRequest('/api/tasks', { cookie: userCookie }));
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { tasks: Record<string, unknown>[] };
    const firstSummary = listBody.tasks[0];
    expect(firstSummary).toBeDefined();
    if (firstSummary) {
      expect(Object.keys(firstSummary).sort()).toEqual(EXPECTED_SUMMARY_KEYS);
      expect(firstSummary).not.toHaveProperty('requestId');
      expect(firstSummary).not.toHaveProperty('deletedAt');
      expect(firstSummary).not.toHaveProperty('passwordHash');
    }

    const detailRes = await getTask(
      buildRequest(`/api/tasks/${fixtures.tasks.completedForB.id}`, { cookie: userCookie }),
      createRouteContext(fixtures.tasks.completedForB.id),
    );
    expect(detailRes.status).toBe(200);
    const detailBody = (await detailRes.json()) as { task: Record<string, unknown> };
    expect(Object.keys(detailBody.task).sort()).toEqual(EXPECTED_DETAIL_KEYS);
    expect(detailBody.task).not.toHaveProperty('requestId');
    expect(detailBody.task).not.toHaveProperty('deletedAt');
    expect(detailBody.task).not.toHaveProperty('passwordHash');
  });
});
