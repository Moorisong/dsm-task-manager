import '../support/setup-env';

import { randomUUID } from 'node:crypto';

import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { DELETE as deleteTask, PATCH as updateTask } from '@/app/api/tasks/[id]/route';
import { POST as createTask } from '@/app/api/tasks/route';
import { ERROR_CODE } from '@/shared/api/error-codes';

import { kstDateFromToday } from '../support/date';
import {
  createStandardFixtures,
  disconnectTestDatabase,
  getTestPrisma,
  resetDatabase,
  type StandardFixtures,
} from '../support/db';
import { buildRequest, createAuthCookie, createRouteContext, nextTestIp } from '../support/http';

const TEST_PASSWORD = 'TestPassword123!';

describe('I08: 중복 등록 멱등성 (requestId)', () => {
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

  // 시나리오: I08-concurrent-same-request-id
  // 검증 내용: 동일 requestId와 동일 본문으로 동시 요청 시 업무 1건만 생성되고 201/200 응답 검증
  // 예상 결과: DB 행 1건, 응답 상태 정렬 결과 [200, 201], 두 응답의 task.id 동일
  it('I08: 동일 requestId 동시 요청은 업무를 1개만 생성하고 201과 200을 반환한다', async () => {
    const requestId = randomUUID();
    const payload = {
      title: '동시 멱등 등록',
      assigneeId: fixtures.userB.id,
      dueDate: kstDateFromToday(10),
      memo: '초기 메모',
      requestId,
    };

    const [res1, res2] = await Promise.all([
      createTask(buildRequest('/api/tasks', { method: 'POST', cookie: adminCookie, body: payload })),
      createTask(buildRequest('/api/tasks', { method: 'POST', cookie: adminCookie, body: payload })),
    ]);

    expect([res1.status, res2.status].sort((a, b) => a - b)).toEqual([200, 201]);

    const body1 = (await res1.json()) as { task: { id: string } };
    const body2 = (await res2.json()) as { task: { id: string } };
    expect(body1.task.id).toBe(body2.task.id);

    const count = await getTestPrisma().task.count({ where: { requestId } });
    expect(count).toBe(1);
  });

  // 시나리오: I08-idempotency-conflicts
  // 검증 내용: 동일 내용·version 0·미삭제 재확인 200, 다른 내용/삭제 후/수정 후 원복(version>0) 409 검증
  // 예상 결과: 재확인 200, 다른 내용·삭제 후·원복 후 재요청 모두 409 CONFLICT
  it('I08: 동일 내용·version 0 재확인은 200, 다른 내용·삭제 후·수정 후 원복은 409를 반환한다', async () => {
    const requestId = randomUUID();
    const basePayload = {
      title: '멱등성 테스트 업무',
      assigneeId: fixtures.userB.id,
      dueDate: kstDateFromToday(15),
      memo: null,
      requestId,
    };

    const createdRes = await createTask(
      buildRequest('/api/tasks', { method: 'POST', cookie: adminCookie, body: basePayload }),
    );
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as { task: { id: string; version: number } };

    // 동일 내용 + version 0 + 미삭제 재확인(빈 문자열 메모는 null로 정규화)
    const retryRes = await createTask(
      buildRequest('/api/tasks', {
        method: 'POST',
        cookie: adminCookie,
        body: { ...basePayload, title: `  ${basePayload.title}  `, memo: '' },
      }),
    );
    expect(retryRes.status).toBe(200);
    const retried = (await retryRes.json()) as { task: { id: string } };
    expect(retried.task.id).toBe(created.task.id);

    // 다른 내용 충돌 409
    const diffRes = await createTask(
      buildRequest('/api/tasks', {
        method: 'POST',
        cookie: adminCookie,
        body: { ...basePayload, title: '다른 제목' },
      }),
    );
    expect(diffRes.status).toBe(409);
    expect(await diffRes.json()).toMatchObject({ code: ERROR_CODE.CONFLICT });

    // 수정 후 원래 내용 복원(version === 2 > 0) 충돌 409
    const editRes = await updateTask(
      buildRequest(`/api/tasks/${created.task.id}`, {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          title: '임시 변경 제목',
          assigneeId: basePayload.assigneeId,
          dueDate: basePayload.dueDate,
          memo: basePayload.memo,
          version: 0,
        },
      }),
      createRouteContext(created.task.id),
    );
    expect(editRes.status).toBe(200);

    const restoreRes = await updateTask(
      buildRequest(`/api/tasks/${created.task.id}`, {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          title: basePayload.title,
          assigneeId: basePayload.assigneeId,
          dueDate: basePayload.dueDate,
          memo: basePayload.memo,
          version: 1,
        },
      }),
      createRouteContext(created.task.id),
    );
    expect(restoreRes.status).toBe(200);

    const afterRestoreRes = await createTask(
      buildRequest('/api/tasks', { method: 'POST', cookie: adminCookie, body: basePayload }),
    );
    expect(afterRestoreRes.status).toBe(409);
    expect(await afterRestoreRes.json()).toMatchObject({ code: ERROR_CODE.CONFLICT });

    // 별도 requestId 생성 후 논리 삭제 시 409
    const deletedRequestId = randomUUID();
    const deleteTargetPayload = { ...basePayload, requestId: deletedRequestId };
    const createForDeleteRes = await createTask(
      buildRequest('/api/tasks', { method: 'POST', cookie: adminCookie, body: deleteTargetPayload }),
    );
    expect(createForDeleteRes.status).toBe(201);
    const deleteTarget = (await createForDeleteRes.json()) as { task: { id: string; version: number } };

    const delRes = await deleteTask(
      buildRequest(`/api/tasks/${deleteTarget.task.id}`, {
        method: 'DELETE',
        cookie: adminCookie,
        body: { version: deleteTarget.task.version },
      }),
      createRouteContext(deleteTarget.task.id),
    );
    expect(delRes.status).toBe(204);

    const afterDeleteRes = await createTask(
      buildRequest('/api/tasks', { method: 'POST', cookie: adminCookie, body: deleteTargetPayload }),
    );
    expect(afterDeleteRes.status).toBe(409);
    expect(await afterDeleteRes.json()).toMatchObject({ code: ERROR_CODE.CONFLICT });
  });
});
