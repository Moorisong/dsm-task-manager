import '../support/setup-env';

import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as getDashboard } from '@/app/api/dashboard/route';
import { DELETE as deleteTask, GET as getTask, PATCH as updateTask } from '@/app/api/tasks/[id]/route';
import { PATCH as changeTaskStatus } from '@/app/api/tasks/[id]/status/route';
import { GET as listTasks } from '@/app/api/tasks/route';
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

describe('I05 & I06: 업무 수정·재배정 및 논리 삭제', () => {
  let fixtures: StandardFixtures;
  let adminCookie: string;
  let userBCookie: string;
  let userCCookie: string;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await createStandardFixtures();
    adminCookie = await createAuthCookie(fixtures.adminA.username, TEST_PASSWORD, nextTestIp());
    userBCookie = await createAuthCookie(fixtures.userB.username, TEST_PASSWORD, nextTestIp());
    userCCookie = await createAuthCookie(fixtures.userC.username, TEST_PASSWORD, nextTestIp());
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  // 시나리오: I05-update-all-statuses-preserve-timestamps
  // 검증 내용: 모든 상태(PENDING/IN_PROGRESS/COMPLETED)에서 관리자 수정 허용, 상태·시각 보존, version +1 검증
  // 예상 결과: 3개 상태 모두 200 반환, status/startedAt/completedAt 불변, version 각각 +1
  it('I05: 모든 상태 업무 수정이 200으로 허용되며 상태·시각이 보존되고 version이 1 증가한다', async () => {
    const targets = [fixtures.tasks.pendingForB, fixtures.tasks.inProgressForB, fixtures.tasks.completedForB];
    const updatedDueDate = kstDateFromToday(10);

    for (const target of targets) {
      const res = await updateTask(
        buildRequest(`/api/tasks/${target.id}`, {
          method: 'PATCH',
          cookie: adminCookie,
          body: {
            title: `${target.title} 수정됨`,
            assigneeId: target.assigneeId,
            dueDate: updatedDueDate,
            memo: '수정 메모',
            version: target.version,
          },
        }),
        createRouteContext(target.id),
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        task: {
          title: string;
          memo: string | null;
          dueDate: string;
          status: string;
          startedAt: string | null;
          completedAt: string | null;
          version: number;
        };
      };

      expect(body.task.title).toBe(`${target.title} 수정됨`);
      expect(body.task.memo).toBe('수정 메모');
      expect(body.task.dueDate).toBe(updatedDueDate);
      expect(body.task.status).toBe(target.status);
      expect(body.task.startedAt).toBe(target.startedAt ? target.startedAt.toISOString() : null);
      expect(body.task.completedAt).toBe(target.completedAt ? target.completedAt.toISOString() : null);
      expect(body.task.version).toBe(target.version + 1);
    }
  });

  // 시나리오: I05-reassign-permission-transfer
  // 검증 내용: 담당자 재배정(userB → userC) 직후 이전 담당자 상태 변경 403, 새 담당자 200 검증
  // 예상 결과: 재배정 200, userB 403 FORBIDDEN, userC 200 및 IN_PROGRESS 전이 성공
  it('I05: 재배정 직후 이전 담당자는 403, 새 담당자는 200으로 상태 변경 권한이 즉시 이전된다', async () => {
    const task = fixtures.tasks.pendingForB;
    const reassignRes = await updateTask(
      buildRequest(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          title: task.title,
          assigneeId: fixtures.userC.id,
          dueDate: toDateOnlyString(task.dueDate),
          memo: null,
          version: task.version,
        },
      }),
      createRouteContext(task.id),
    );
    expect(reassignRes.status).toBe(200);
    const reassigned = (await reassignRes.json()) as { task: { version: number; assigneeId: string } };
    expect(reassigned.task.assigneeId).toBe(fixtures.userC.id);
    expect(reassigned.task.version).toBe(task.version + 1);

    const oldAssigneeRes = await changeTaskStatus(
      buildRequest(`/api/tasks/${task.id}/status`, {
        method: 'PATCH',
        cookie: userBCookie,
        body: { status: TASK_STATUS.IN_PROGRESS, version: reassigned.task.version },
      }),
      createRouteContext(task.id),
    );
    expect(oldAssigneeRes.status).toBe(403);
    expect(await oldAssigneeRes.json()).toMatchObject({ code: ERROR_CODE.FORBIDDEN });

    const newAssigneeRes = await changeTaskStatus(
      buildRequest(`/api/tasks/${task.id}/status`, {
        method: 'PATCH',
        cookie: userCCookie,
        body: { status: TASK_STATUS.IN_PROGRESS, version: reassigned.task.version },
      }),
      createRouteContext(task.id),
    );
    expect(newAssigneeRes.status).toBe(200);
    const updated = (await newAssigneeRes.json()) as { task: { status: string; version: number } };
    expect(updated.task.status).toBe(TASK_STATUS.IN_PROGRESS);
    expect(updated.task.version).toBe(reassigned.task.version + 1);
  });

  // 시나리오: I06-soft-delete-all-statuses
  // 검증 내용: 모든 상태 업무 삭제 204, deletedAt 기록·원본 보존, 목록·상세·집계 제외, 후속 변경 404 검증
  // 예상 결과: 삭제 204, DB 행 유지(deletedAt != null), 이후 PATCH/DELETE/상태변경/상세 404, 집계 제외
  it('I06: 모든 상태 업무를 204 논리 삭제하고 원본 보존, 조회/집계 제외, 후속 요청 404를 보장한다', async () => {
    const db = getTestPrisma();
    const targets = [fixtures.tasks.pendingForB, fixtures.tasks.inProgressForB, fixtures.tasks.completedForB];
    const validDueDate = kstDateFromToday(7);

    for (const target of targets) {
      const delRes = await deleteTask(
        buildRequest(`/api/tasks/${target.id}`, {
          method: 'DELETE',
          cookie: adminCookie,
          body: { version: target.version },
        }),
        createRouteContext(target.id),
      );
      expect(delRes.status).toBe(204);
      expect(delRes.headers.get('Cache-Control')).toBe('no-store');

      const dbRow = await db.task.findUnique({ where: { id: target.id } });
      expect(dbRow).not.toBeNull();
      expect(dbRow?.deletedAt).not.toBeNull();
      expect(dbRow?.title).toBe(target.title);
      expect(dbRow?.status).toBe(target.status);
      expect(dbRow?.assigneeId).toBe(target.assigneeId);
      expect(dbRow?.startedAt?.getTime() ?? null).toBe(target.startedAt?.getTime() ?? null);
      expect(dbRow?.completedAt?.getTime() ?? null).toBe(target.completedAt?.getTime() ?? null);
      expect(dbRow?.version).toBe(target.version + 1);

      const postDeleteVersion = target.version + 1;
      const [afterGet, afterPatch, afterDelete, afterStatus] = await Promise.all([
        getTask(buildRequest(`/api/tasks/${target.id}`, { cookie: adminCookie }), createRouteContext(target.id)),
        updateTask(
          buildRequest(`/api/tasks/${target.id}`, {
            method: 'PATCH',
            cookie: adminCookie,
            body: {
              title: '삭제 후 수정',
              assigneeId: target.assigneeId,
              dueDate: validDueDate,
              version: postDeleteVersion,
            },
          }),
          createRouteContext(target.id),
        ),
        deleteTask(
          buildRequest(`/api/tasks/${target.id}`, {
            method: 'DELETE',
            cookie: adminCookie,
            body: { version: postDeleteVersion },
          }),
          createRouteContext(target.id),
        ),
        changeTaskStatus(
          buildRequest(`/api/tasks/${target.id}/status`, {
            method: 'PATCH',
            cookie: adminCookie,
            body: { status: TASK_STATUS.COMPLETED, version: postDeleteVersion },
          }),
          createRouteContext(target.id),
        ),
      ]);

      for (const res of [afterGet, afterPatch, afterDelete, afterStatus]) {
        expect(res.status).toBe(404);
        expect(await res.json()).toMatchObject({ code: ERROR_CODE.NOT_FOUND });
      }
    }

    const listRes = await listTasks(buildRequest('/api/tasks', { cookie: adminCookie }));
    const listBody = (await listRes.json()) as { tasks: Array<{ id: string }> };
    expect(listBody.tasks).toHaveLength(3);
    for (const target of targets) {
      expect(listBody.tasks.map((t) => t.id)).not.toContain(target.id);
    }

    const dashRes = await getDashboard(buildRequest('/api/dashboard', { cookie: adminCookie }));
    const dashBody = (await dashRes.json()) as {
      totals: { total: number; pending: number; inProgress: number; completed: number; remaining: number };
      assignees: Array<{ assigneeId: string; total: number }>;
    };
    expect(dashBody.totals).toEqual({
      total: 3,
      pending: 1,
      inProgress: 1,
      completed: 1,
      remaining: 2,
    });
    expect(dashBody.assignees.find((a) => a.assigneeId === fixtures.userB.id)?.total).toBe(0);
  });
});
