import '../support/setup-env';

import { randomUUID } from 'node:crypto';

import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as getDashboard } from '@/app/api/dashboard/route';
import { DELETE as deleteTask, GET as getTask, PATCH as updateTask } from '@/app/api/tasks/[id]/route';
import { PATCH as changeTaskStatus } from '@/app/api/tasks/[id]/status/route';
import { GET as listTasks, POST as createTask } from '@/app/api/tasks/route';
import { GET as getUsers } from '@/app/api/users/route';
import { ERROR_CODE } from '@/shared/api/error-codes';
import { TASK_STATUS } from '@/shared/task/task-status';

import { kstDateFromToday } from '../support/date';
import { createStandardFixtures, disconnectTestDatabase, resetDatabase, type StandardFixtures } from '../support/db';
import { buildRequest, createAuthCookie, createRouteContext, nextTestIp } from '../support/http';

const TEST_PASSWORD = 'TestPassword123!';

describe('I02: API 권한 및 역할 기반 접근 제어 (RBAC)', () => {
  let fixtures: StandardFixtures;
  let adminCookie: string;
  let userBCookie: string;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await createStandardFixtures();
    adminCookie = await createAuthCookie(fixtures.adminA.username, TEST_PASSWORD, nextTestIp());
    userBCookie = await createAuthCookie(fixtures.userB.username, TEST_PASSWORD, nextTestIp());
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  // 시나리오: I02-unauthenticated-all-routes
  // 검증 내용: 모든 보호 API에 인증 쿠키 없이 요청 시 차단 여부 검증
  // 예상 결과: 모든 보호 엔드포인트가 401 UNAUTHENTICATED 반환
  it('I02: 모든 보호 API의 미인증 접근을 401로 거부한다', async () => {
    const taskId = fixtures.tasks.pendingForB.id;
    const context = createRouteContext(taskId);
    const validDueDate = kstDateFromToday(7);

    const responses = await Promise.all([
      getUsers(buildRequest('/api/users')),
      listTasks(buildRequest('/api/tasks')),
      createTask(
        buildRequest('/api/tasks', {
          method: 'POST',
          body: {
            title: '미인증 등록',
            assigneeId: fixtures.userB.id,
            dueDate: validDueDate,
            requestId: randomUUID(),
          },
        }),
      ),
      getTask(buildRequest(`/api/tasks/${taskId}`), context),
      updateTask(
        buildRequest(`/api/tasks/${taskId}`, {
          method: 'PATCH',
          body: {
            title: '미인증 수정',
            assigneeId: fixtures.userB.id,
            dueDate: validDueDate,
            version: 0,
          },
        }),
        context,
      ),
      deleteTask(buildRequest(`/api/tasks/${taskId}`, { method: 'DELETE', body: { version: 0 } }), context),
      changeTaskStatus(
        buildRequest(`/api/tasks/${taskId}/status`, {
          method: 'PATCH',
          body: { status: TASK_STATUS.IN_PROGRESS, version: 0 },
        }),
        context,
      ),
      getDashboard(buildRequest('/api/dashboard')),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(401);
      const body: unknown = await response.json();
      expect(body).toMatchObject({ code: ERROR_CODE.UNAUTHENTICATED });
    }
  });

  // 시나리오: I02-user-forbidden-and-allowed
  // 검증 내용: 일반 사용자(userB)의 관리자 전용 API 차단 및 조회/본인 상태변경 허용, 타인 상태변경 차단 검증
  // 예상 결과: 등록·수정·삭제·집계 403, 전체/담당자 조회·상세 200, 본인 상태 변경 200, 타인 상태 변경 403
  it('I02: 일반 사용자는 관리자 기능을 403으로 거부당하고 조회 및 본인 상태 변경만 허용된다', async () => {
    const ownTask = fixtures.tasks.pendingForB;
    const otherTask = fixtures.tasks.pendingForC;
    const validDueDate = kstDateFromToday(7);

    const forbiddenResponses = await Promise.all([
      createTask(
        buildRequest('/api/tasks', {
          method: 'POST',
          cookie: userBCookie,
          body: {
            title: '권한 없는 등록',
            assigneeId: fixtures.userB.id,
            dueDate: validDueDate,
            requestId: randomUUID(),
          },
        }),
      ),
      updateTask(
        buildRequest(`/api/tasks/${ownTask.id}`, {
          method: 'PATCH',
          cookie: userBCookie,
          body: {
            title: '권한 없는 수정',
            assigneeId: fixtures.userB.id,
            dueDate: validDueDate,
            version: ownTask.version,
          },
        }),
        createRouteContext(ownTask.id),
      ),
      deleteTask(
        buildRequest(`/api/tasks/${ownTask.id}`, {
          method: 'DELETE',
          cookie: userBCookie,
          body: { version: ownTask.version },
        }),
        createRouteContext(ownTask.id),
      ),
      getDashboard(buildRequest('/api/dashboard', { cookie: userBCookie })),
      changeTaskStatus(
        buildRequest(`/api/tasks/${otherTask.id}/status`, {
          method: 'PATCH',
          cookie: userBCookie,
          body: { status: TASK_STATUS.IN_PROGRESS, version: otherTask.version },
        }),
        createRouteContext(otherTask.id),
      ),
    ]);

    for (const res of forbiddenResponses) {
      expect(res.status).toBe(403);
      const body: unknown = await res.json();
      expect(body).toMatchObject({ code: ERROR_CODE.FORBIDDEN });
    }

    const allowedList = await listTasks(buildRequest('/api/tasks', { cookie: userBCookie }));
    const filteredList = await listTasks(
      buildRequest(`/api/tasks?assigneeId=${fixtures.userC.id}`, { cookie: userBCookie }),
    );
    const ownDetail = await getTask(
      buildRequest(`/api/tasks/${ownTask.id}`, { cookie: userBCookie }),
      createRouteContext(ownTask.id),
    );
    const ownStatus = await changeTaskStatus(
      buildRequest(`/api/tasks/${ownTask.id}/status`, {
        method: 'PATCH',
        cookie: userBCookie,
        body: { status: TASK_STATUS.IN_PROGRESS, version: ownTask.version },
      }),
      createRouteContext(ownTask.id),
    );

    expect(allowedList.status).toBe(200);
    expect(filteredList.status).toBe(200);
    expect(ownDetail.status).toBe(200);
    expect(ownStatus.status).toBe(200);
  });

  // 시나리오: I02-admin-full-access
  // 검증 내용: 관리자(adminA)가 사용자 목록, 집계, 등록, 조회, 수정, 상태 변경, 삭제 전체 권한을 행사할 수 있는지 검증
  // 예상 결과: 등록 201, 조회/수정/상태변경/집계/사용자목록 200, 삭제 204
  it('I02: 관리자는 모든 보호 API의 전체 권한을 허용받는다', async () => {
    const usersRes = await getUsers(buildRequest('/api/users', { cookie: adminCookie }));
    const dashboardRes = await getDashboard(buildRequest('/api/dashboard', { cookie: adminCookie }));
    expect(usersRes.status).toBe(200);
    expect(dashboardRes.status).toBe(200);

    const validDueDate = kstDateFromToday(7);
    const updatedDueDate = kstDateFromToday(14);
    const createRes = await createTask(
      buildRequest('/api/tasks', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          title: '관리자 등록 업무',
          assigneeId: fixtures.userB.id,
          dueDate: validDueDate,
          requestId: randomUUID(),
        },
      }),
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as { task: { id: string; version: number } };
    const createdId = createdBody.task.id;

    const getRes = await getTask(
      buildRequest(`/api/tasks/${createdId}`, { cookie: adminCookie }),
      createRouteContext(createdId),
    );
    expect(getRes.status).toBe(200);

    const patchRes = await updateTask(
      buildRequest(`/api/tasks/${createdId}`, {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          title: '관리자 수정 업무',
          assigneeId: fixtures.userC.id,
          dueDate: updatedDueDate,
          memo: '메모',
          version: createdBody.task.version,
        },
      }),
      createRouteContext(createdId),
    );
    expect(patchRes.status).toBe(200);
    const patchedBody = (await patchRes.json()) as { task: { version: number } };

    const statusRes = await changeTaskStatus(
      buildRequest(`/api/tasks/${createdId}/status`, {
        method: 'PATCH',
        cookie: adminCookie,
        body: { status: TASK_STATUS.IN_PROGRESS, version: patchedBody.task.version },
      }),
      createRouteContext(createdId),
    );
    expect(statusRes.status).toBe(200);
    const statusBody = (await statusRes.json()) as { task: { version: number } };

    const deleteRes = await deleteTask(
      buildRequest(`/api/tasks/${createdId}`, {
        method: 'DELETE',
        cookie: adminCookie,
        body: { version: statusBody.task.version },
      }),
      createRouteContext(createdId),
    );
    expect(deleteRes.status).toBe(204);
  });
});
