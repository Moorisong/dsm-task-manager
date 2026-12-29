import '../support/setup-env';

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DELETE as deleteTask, PATCH as updateTask } from '@/app/api/tasks/[id]/route';
import { PATCH as changeTaskStatus } from '@/app/api/tasks/[id]/status/route';
import { notificationTransport } from '@/server/notifications/discord-notifier';
import { clock } from '@/server/tasks/clock';
import { TASK_STATUS } from '@/shared/task/task-status';
import type { NotificationResult, TaskDetail } from '@/shared/task/task.types';
import { formatKstDateTime } from '@/shared/time/format';

import {
  createStandardFixtures,
  disconnectTestDatabase,
  getTestPrisma,
  resetDatabase,
  type StandardFixtures,
} from '../support/db';
import { buildRequest, createAuthCookie, createRouteContext, nextTestIp } from '../support/http';

const TEST_PASSWORD = 'TestPassword123!';
const TEST_WEBHOOK_URL = 'https://discord.example.test/api/webhooks/123456/test-token';
const COMPLETED_AT = new Date('2026-12-20T09:05:00.000Z');
const EXPECTED_ELAPSED_SECONDS = 300;
const EXPECTED_ELAPSED_LABEL = '**소요 시간**\n5분';
const UPDATED_TITLE = '알림 전송 중 수정된 제목';
const UPDATED_DUE_DATE = '2027-01-15';
const ORIGINAL_CLOCK_NOW = clock.now;
const ORIGINAL_TRANSPORT_FETCH = notificationTransport.fetch;
const ORIGINAL_WEBHOOK_URL = process.env.DISCORD_WEBHOOK_URL;

interface StatusResponseBody {
  task: TaskDetail;
  notification: NotificationResult;
}

function parseDiscordContent(body: BodyInit | null | undefined): string {
  if (typeof body !== 'string') {
    throw new Error('Discord 요청 본문이 문자열이 아닙니다.');
  }

  const parsed: unknown = JSON.parse(body);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('embeds' in parsed) ||
    !Array.isArray(parsed.embeds) ||
    parsed.embeds.length === 0
  ) {
    throw new Error('Discord 요청 본문에 embeds 배열이 없습니다.');
  }
  const first: unknown = parsed.embeds[0];
  if (
    typeof first !== 'object' ||
    first === null ||
    !('description' in first) ||
    typeof first.description !== 'string'
  ) {
    throw new Error('Discord Embed에 description 문자열이 없습니다.');
  }

  return first.description;
}

describe('I09 & I10: 상태 완료 커밋 스냅샷 및 알림 격리', () => {
  let fixtures: StandardFixtures;
  let adminCookie: string;
  let userBCookie: string;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await createStandardFixtures();
    adminCookie = await createAuthCookie(fixtures.adminA.username, TEST_PASSWORD, nextTestIp());
    userBCookie = await createAuthCookie(fixtures.userB.username, TEST_PASSWORD, nextTestIp());
    process.env.DISCORD_WEBHOOK_URL = TEST_WEBHOOK_URL;
    clock.now = (): Date => COMPLETED_AT;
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

  // 시나리오: I09-I10-snapshot-survives-concurrent-update
  // 검증 내용: 완료 알림 전송 중 다른 관리자가 업무 제목을 변경하고 재배정하더라도
  //   상태 변경 응답 DTO와 Discord 알림 본문이 완료 커밋 시점 스냅샷을 유지하는지 검증
  // 예상 결과: 관리자 수정 200(데드락 없음), 상태 변경 200(변조 없음), 알림 본문에 원본 제목/담당자 포함 및 수정 값 미포함
  it('I09/I10: 완료 알림 전송 중 다른 관리자가 수정·재배정해도 응답 DTO와 알림 본문은 완료 커밋 스냅샷을 유지한다', async () => {
    const task = fixtures.tasks.inProgressForB;
    const context = createRouteContext(task.id);
    const committedVersion = task.version + 1;
    let capturedContent = '';
    let concurrentUpdateStatus: number | null = null;

    notificationTransport.fetch = vi.fn(
      async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]): Promise<Response> => {
        capturedContent = parseDiscordContent(init?.body);
        const updateRes = await updateTask(
          buildRequest(`/api/tasks/${task.id}`, {
            method: 'PATCH',
            cookie: adminCookie,
            body: {
              title: UPDATED_TITLE,
              assigneeId: fixtures.userC.id,
              dueDate: UPDATED_DUE_DATE,
              memo: '동시 수정 메모',
              version: committedVersion,
            },
          }),
          context,
        );
        concurrentUpdateStatus = updateRes.status;
        return new Response(null, { status: 204 });
      },
    );

    const res = await changeTaskStatus(
      buildRequest(`/api/tasks/${task.id}/status`, {
        method: 'PATCH',
        cookie: userBCookie,
        body: { status: TASK_STATUS.COMPLETED, version: task.version },
      }),
      context,
    );

    expect(concurrentUpdateStatus).toBe(200);
    expect(res.status).toBe(200);

    const body = (await res.json()) as StatusResponseBody;
    expect(body.notification).toBe('sent');
    expect(body.task).toMatchObject({
      id: task.id,
      title: task.title,
      assigneeId: fixtures.userB.id,
      assigneeName: fixtures.userB.displayName,
      status: TASK_STATUS.COMPLETED,
      completedAt: COMPLETED_AT.toISOString(),
      elapsedSeconds: EXPECTED_ELAPSED_SECONDS,
      version: committedVersion,
    });

    expect(capturedContent).toContain(`**업무명**\n${task.title}`);
    expect(capturedContent).toContain(`**담당자**\n${fixtures.userB.displayName}`);
    expect(capturedContent).toContain(`**완료 시각 (KST)**\n${formatKstDateTime(COMPLETED_AT)}`);
    expect(capturedContent).toContain(EXPECTED_ELAPSED_LABEL);
    expect(capturedContent).not.toContain(UPDATED_TITLE);
    expect(capturedContent).not.toContain(fixtures.userC.displayName);

    const dbRow = await getTestPrisma().task.findUnique({ where: { id: task.id } });
    expect(dbRow?.title).toBe(UPDATED_TITLE);
    expect(dbRow?.assigneeId).toBe(fixtures.userC.id);
    expect(dbRow?.version).toBe(committedVersion + 1);
  });

  // 시나리오: I09-I10-snapshot-survives-concurrent-delete
  // 검증 내용: 완료 알림 전송 중 다른 관리자가 업무를 삭제하더라도
  //   상태 변경 응답 DTO와 Discord 알림 본문이 완료 커밋 시점 스냅샷을 유지하고 404가 발생하지 않는지 검증
  // 예상 결과: 관리자 삭제 204(데드락 없음), 상태 변경 200(404 미발생), 알림 본문에 원본 제목/담당자 포함
  it('I09/I10: 완료 알림 전송 중 다른 관리자가 삭제해도 404 없이 응답 DTO와 알림 본문 스냅샷을 유지한다', async () => {
    const task = fixtures.tasks.inProgressForB;
    const context = createRouteContext(task.id);
    const committedVersion = task.version + 1;
    let capturedContent = '';
    let concurrentDeleteStatus: number | null = null;

    notificationTransport.fetch = vi.fn(
      async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]): Promise<Response> => {
        capturedContent = parseDiscordContent(init?.body);
        const deleteRes = await deleteTask(
          buildRequest(`/api/tasks/${task.id}`, {
            method: 'DELETE',
            cookie: adminCookie,
            body: { version: committedVersion },
          }),
          context,
        );
        concurrentDeleteStatus = deleteRes.status;
        return new Response(null, { status: 204 });
      },
    );

    const res = await changeTaskStatus(
      buildRequest(`/api/tasks/${task.id}/status`, {
        method: 'PATCH',
        cookie: userBCookie,
        body: { status: TASK_STATUS.COMPLETED, version: task.version },
      }),
      context,
    );

    expect(concurrentDeleteStatus).toBe(204);
    expect(res.status).toBe(200);

    const body = (await res.json()) as StatusResponseBody;
    expect(body.notification).toBe('sent');
    expect(body.task).toMatchObject({
      id: task.id,
      title: task.title,
      assigneeId: fixtures.userB.id,
      assigneeName: fixtures.userB.displayName,
      status: TASK_STATUS.COMPLETED,
      completedAt: COMPLETED_AT.toISOString(),
      elapsedSeconds: EXPECTED_ELAPSED_SECONDS,
      version: committedVersion,
    });

    expect(capturedContent).toContain(`**업무명**\n${task.title}`);
    expect(capturedContent).toContain(`**담당자**\n${fixtures.userB.displayName}`);
    expect(capturedContent).toContain(`**완료 시각 (KST)**\n${formatKstDateTime(COMPLETED_AT)}`);
    expect(capturedContent).toContain(EXPECTED_ELAPSED_LABEL);

    const dbRow = await getTestPrisma().task.findUnique({ where: { id: task.id } });
    expect(dbRow?.deletedAt).not.toBeNull();
    expect(dbRow?.version).toBe(committedVersion + 1);
  });

  // 시나리오: I10-notification-failure-keeps-committed-snapshot
  // 검증 내용: 완료 알림 전송이 실패하더라도 완료 커밋은 유지되고 응답은 200과 notification='failed'를 반환하는지 검증
  // 예상 결과: 상태 변경 200, notification='failed', DB 상태는 COMPLETED 및 version +1 유지
  it('I10: 완료 알림 전송이 실패해도 완료 저장은 취소되지 않고 커밋 스냅샷을 반환한다', async () => {
    const task = fixtures.tasks.inProgressForB;
    const context = createRouteContext(task.id);
    const committedVersion = task.version + 1;

    notificationTransport.fetch = vi.fn().mockRejectedValue(new Error('network failure'));

    const res = await changeTaskStatus(
      buildRequest(`/api/tasks/${task.id}/status`, {
        method: 'PATCH',
        cookie: userBCookie,
        body: { status: TASK_STATUS.COMPLETED, version: task.version },
      }),
      context,
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as StatusResponseBody;
    expect(body.notification).toBe('failed');
    expect(body.task).toMatchObject({
      id: task.id,
      title: task.title,
      status: TASK_STATUS.COMPLETED,
      completedAt: COMPLETED_AT.toISOString(),
      elapsedSeconds: EXPECTED_ELAPSED_SECONDS,
      version: committedVersion,
    });

    const dbRow = await getTestPrisma().task.findUnique({ where: { id: task.id } });
    expect(dbRow?.status).toBe(TASK_STATUS.COMPLETED);
    expect(dbRow?.completedAt?.toISOString()).toBe(COMPLETED_AT.toISOString());
    expect(dbRow?.version).toBe(committedVersion);
  });
});
