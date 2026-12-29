import '../support/setup-env';

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PATCH as changeTaskStatus } from '@/app/api/tasks/[id]/status/route';
import { notificationTransport } from '@/server/notifications/discord-notifier';
import { clock } from '@/server/tasks/clock';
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
const FAKE_WEBHOOK_URL = 'https://discord.example.test/api/webhooks/999999/fake-token';
const ORIGINAL_FETCH = notificationTransport.fetch;
const ORIGINAL_CLOCK_NOW = clock.now;
const ORIGINAL_WEBHOOK_URL = process.env.DISCORD_WEBHOOK_URL;

describe('I10: Discord 완료 알림 경계', () => {
  let fixtures: StandardFixtures;
  let userBCookie: string;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await createStandardFixtures();
    userBCookie = await createAuthCookie(fixtures.userB.username, TEST_PASSWORD, nextTestIp());
    process.env.DISCORD_WEBHOOK_URL = FAKE_WEBHOOK_URL;
    clock.now = (): Date => new Date('2026-12-20T10:30:00.000Z');
  });

  afterEach(() => {
    notificationTransport.fetch = ORIGINAL_FETCH;
    clock.now = ORIGINAL_CLOCK_NOW;
    process.env.DISCORD_WEBHOOK_URL = ORIGINAL_WEBHOOK_URL;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    notificationTransport.fetch = ORIGINAL_FETCH;
    clock.now = ORIGINAL_CLOCK_NOW;
    process.env.DISCORD_WEBHOOK_URL = ORIGINAL_WEBHOOK_URL;
    await disconnectTestDatabase();
  });

  // 시나리오: I10-send-after-commit-and-safe-payload
  // 검증 내용: 완료 커밋 이후 1회 발송, 중복 완료 409 미발송, allowed_mentions.parse=[] 및 메모 미포함 검증
  // 예상 결과: fetch 호출 시 DB 이미 COMPLETED, 1회만 호출, allowed_mentions.parse === [], 메모 문자열 미포함
  it('I10: 완료 커밋 후 1회 전송하고 멘션 차단 및 메모 제외를 지키며 중복 완료 시 추가 발송하지 않는다', async () => {
    const secretMemo = '내부 민감 메모 SECRET_MEMO_999';
    const task = await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: '알림 검증 업무 @everyone',
      memo: secretMemo,
      status: TASK_STATUS.IN_PROGRESS,
      startedAt: new Date('2026-12-20T09:00:00.000Z'),
    });

    let committedStatusAtFetch: string | undefined;
    let capturedBody = '';
    const fetchSpy = vi.spyOn(notificationTransport, 'fetch').mockImplementation(async (_input, init) => {
      const dbRow = await getTestPrisma().task.findUnique({ where: { id: task.id } });
      committedStatusAtFetch = dbRow?.status;
      capturedBody = typeof init?.body === 'string' ? init.body : '';
      return new Response(null, { status: 204 });
    });

    const completeRes = await changeTaskStatus(
      buildRequest(`/api/tasks/${task.id}/status`, {
        method: 'PATCH',
        cookie: userBCookie,
        body: { status: TASK_STATUS.COMPLETED, version: task.version },
      }),
      createRouteContext(task.id),
    );
    expect(completeRes.status).toBe(200);
    const completeBody = (await completeRes.json()) as { notification: string | null };
    expect(completeBody.notification).toBe('sent');
    expect(committedStatusAtFetch).toBe(TASK_STATUS.COMPLETED);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(FAKE_WEBHOOK_URL);

    const parsedPayload = JSON.parse(capturedBody) as {
      username: string;
      embeds: Array<{ title: string; description: string; color: number }>;
      allowed_mentions: { parse: unknown[] };
    };
    expect(parsedPayload.allowed_mentions).toEqual({ parse: [] });
    expect(parsedPayload.username).toBe('DSM Task Manager');
    expect(parsedPayload.embeds[0]?.description).toContain(task.title);
    expect(parsedPayload.embeds[0]?.description).toContain(fixtures.userB.displayName);
    expect(parsedPayload.embeds[0]?.description).not.toContain(secretMemo);

    // 중복 완료 요청 409 시 추가 발송 없음
    const duplicateRes = await changeTaskStatus(
      buildRequest(`/api/tasks/${task.id}/status`, {
        method: 'PATCH',
        cookie: userBCookie,
        body: { status: TASK_STATUS.COMPLETED, version: task.version + 1 },
      }),
      createRouteContext(task.id),
    );
    expect(duplicateRes.status).toBe(409);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  // 시나리오: I10-http-error-and-timeouts
  // 검증 내용: HTTP 500, TimeoutError, AbortError 발생 시 완료 상태 유지, notification='failed', 재시도 없음 검증
  // 예상 결과: 각 경우 모두 200, notification === 'failed', DB COMPLETED 유지, fetch 정확히 1회 호출
  it('I10: HTTP 500 및 타임아웃(TimeoutError/AbortError) 시 완료 상태를 유지하고 재시도 없이 failed를 반환한다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const failureModes = [
      {
        label: 'HTTP 500',
        mockFn: (): Promise<Response> => Promise.resolve(new Response('error', { status: 500 })),
      },
      {
        label: 'TimeoutError',
        mockFn: (): Promise<Response> => Promise.reject(new DOMException('timed out', 'TimeoutError')),
      },
      {
        label: 'AbortError',
        mockFn: (): Promise<Response> => Promise.reject(new DOMException('aborted', 'AbortError')),
      },
    ];

    for (const mode of failureModes) {
      const task = await createTaskFixture({
        assigneeId: fixtures.userB.id,
        title: `실패 모드 ${mode.label}`,
        status: TASK_STATUS.IN_PROGRESS,
        startedAt: new Date('2026-12-20T09:00:00.000Z'),
      });

      const fetchSpy = vi.spyOn(notificationTransport, 'fetch').mockImplementation(mode.mockFn);
      const res = await changeTaskStatus(
        buildRequest(`/api/tasks/${task.id}/status`, {
          method: 'PATCH',
          cookie: userBCookie,
          body: { status: TASK_STATUS.COMPLETED, version: task.version },
        }),
        createRouteContext(task.id),
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        task: { status: string; completedAt: string | null };
        notification: string | null;
      };
      expect(body.notification).toBe('failed');
      expect(body.task.status).toBe(TASK_STATUS.COMPLETED);
      expect(body.task.completedAt).not.toBeNull();
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const dbRow = await getTestPrisma().task.findUnique({ where: { id: task.id } });
      expect(dbRow?.status).toBe(TASK_STATUS.COMPLETED);
      fetchSpy.mockRestore();
    }
  });
});
