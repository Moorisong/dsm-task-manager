import '../support/setup-env';

import { randomUUID } from 'node:crypto';

import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as createTask } from '@/app/api/tasks/route';
import { ERROR_CODE } from '@/shared/api/error-codes';
import { TASK_STATUS } from '@/shared/task/task-status';

import {
  createStandardFixtures,
  disconnectTestDatabase,
  getTestPrisma,
  resetDatabase,
  type StandardFixtures,
} from '../support/db';
import { buildRequest, createAuthCookie, nextTestIp } from '../support/http';

const TEST_PASSWORD = 'TestPassword123!';

describe('I03: 업무 등록', () => {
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

  // 시나리오: I03-create-success
  // 검증 내용: 필수 입력과 실제 담당자로 업무 등록 시 HTTP 201 및 DB 초기 상태(PENDING, version 0, 시각 null) 검증
  // 예상 결과: 201 반환, trim된 제목, 빈 메모는 null로 저장, startedAt/completedAt/deletedAt 모두 null
  it('I03: 필수 입력과 실제 담당자로 등록 시 201과 초기 DB 상태를 저장하고 빈 메모는 null로 정규화한다', async () => {
    const requestId = randomUUID();
    const res = await createTask(
      buildRequest('/api/tasks', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          title: '  신규 배너 디자인  ',
          assigneeId: fixtures.userB.id,
          dueDate: '2027-01-15',
          memo: '',
          requestId,
        },
      }),
    );

    expect(res.status).toBe(201);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = (await res.json()) as {
      task: {
        id: string;
        title: string;
        assigneeId: string;
        assigneeName: string;
        dueDate: string;
        memo: string | null;
        status: string;
        startedAt: string | null;
        completedAt: string | null;
        elapsedSeconds: number | null;
        version: number;
      };
    };

    expect(body.task).toMatchObject({
      title: '신규 배너 디자인',
      assigneeId: fixtures.userB.id,
      assigneeName: fixtures.userB.displayName,
      dueDate: '2027-01-15',
      memo: null,
      status: TASK_STATUS.PENDING,
      startedAt: null,
      completedAt: null,
      elapsedSeconds: null,
      version: 0,
    });

    const dbRow = await getTestPrisma().task.findUnique({ where: { id: body.task.id } });
    expect(dbRow).not.toBeNull();
    expect(dbRow?.title).toBe('신규 배너 디자인');
    expect(dbRow?.memo).toBeNull();
    expect(dbRow?.status).toBe(TASK_STATUS.PENDING);
    expect(dbRow?.version).toBe(0);
    expect(dbRow?.startedAt).toBeNull();
    expect(dbRow?.completedAt).toBeNull();
    expect(dbRow?.deletedAt).toBeNull();
    expect(dbRow?.requestId).toBe(requestId);
  });

  // 시나리오: I03-invalid-and-extra-fields
  // 검증 내용: 잘못된 입력값, 존재하지 않는 담당자, 허용되지 않은 추가 필드 전송 시 400 및 DB 행 수 무변경 검증
  // 예상 결과: 모든 비정상 페이로드가 400 VALIDATION_ERROR 반환, DB 행 수 증가 없음
  it('I03: 잘못된 입력, 없는 담당자, 추가 필드 포함 요청은 400을 반환하고 DB를 변경하지 않는다', async () => {
    const db = getTestPrisma();
    const initialCount = await db.task.count();

    const invalidPayloads: Record<string, unknown>[] = [
      {
        title: '   ',
        assigneeId: fixtures.userB.id,
        dueDate: '2027-01-15',
        requestId: randomUUID(),
      },
      {
        title: 'a'.repeat(101),
        assigneeId: fixtures.userB.id,
        dueDate: '2027-01-15',
        requestId: randomUUID(),
      },
      {
        title: '잘못된 날짜',
        assigneeId: fixtures.userB.id,
        dueDate: '2027-02-29',
        requestId: randomUUID(),
      },
      {
        title: '없는 담당자',
        assigneeId: randomUUID(),
        dueDate: '2027-01-15',
        requestId: randomUUID(),
      },
      {
        title: '추가 필드 status',
        assigneeId: fixtures.userB.id,
        dueDate: '2027-01-15',
        requestId: randomUUID(),
        status: TASK_STATUS.COMPLETED,
      },
      {
        title: '추가 필드 version',
        assigneeId: fixtures.userB.id,
        dueDate: '2027-01-15',
        requestId: randomUUID(),
        version: 5,
      },
      {
        title: '추가 필드 startedAt',
        assigneeId: fixtures.userB.id,
        dueDate: '2027-01-15',
        requestId: randomUUID(),
        startedAt: '2027-01-01T00:00:00.000Z',
      },
    ];

    for (const payload of invalidPayloads) {
      const res = await createTask(
        buildRequest('/api/tasks', {
          method: 'POST',
          cookie: adminCookie,
          body: payload,
        }),
      );
      expect(res.status).toBe(400);
      const body: unknown = await res.json();
      expect(body).toMatchObject({ code: ERROR_CODE.VALIDATION_ERROR });
    }

    const finalCount = await db.task.count();
    expect(finalCount).toBe(initialCount);
  });
});
