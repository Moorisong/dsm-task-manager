/**
 * 시나리오 ID: E05-MOBILE-A11Y (모바일 카드·N+1 차단·메모 스크롤 정책)
 * 검증 내용: 목록 진입 시 GET /api/tasks/:id 호출 0회(N+1 차단),
 *           짧은·긴·빈 메모 카드 표시 정책(고정 높이 영역, 빈 메모 안내 문구 표시, 긴 메모 내부 스크롤 가능),
 *           모바일(390×844) 및 PC(1280×800) 뷰포트에서 가로 스크롤 없음.
 * 예상 결과: 반응형 카드 레이아웃이 깨지지 않고, N+1 요청이 없으며, 메모 스크롤 정책이 정확히 동작한다.
 */
import { expect, test, type Request } from '@playwright/test';
import { TaskStatus } from '@prisma/client';

import { kstDateFromToday } from '../support/date';
import { createTaskFixture } from '../support/db';
import {
  disconnectE2eDatabase,
  E2E_PASSWORD,
  E2E_USERNAMES,
  loginAs,
  resetAndSeedE2eFixtures,
  type E2eFixtures,
} from './helpers';

const LONG_MEMO = Array.from({ length: 12 }, (_, index) => `${index + 1}번째 줄 상세 메모 내용입니다.`).join('\n');

test.describe('E05 카드 레이아웃·N+1 차단·메모 정책', () => {
  let fixtures: E2eFixtures;

  test.beforeEach(async () => {
    fixtures = await resetAndSeedE2eFixtures();
  });

  test.afterAll(async () => {
    await disconnectE2eDatabase();
  });

  test('목록 진입 시 GET /api/tasks/:id 0회(N+1 차단), 짧은/긴/빈 메모 표시, PC·모바일 가로 스크롤 없음', async ({
    page,
  }) => {
    const sampleDueDate = kstDateFromToday(3);
    await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: '긴 메모 업무',
      dueDate: sampleDueDate,
      memo: `${LONG_MEMO}\nhttps://example.com/${'a'.repeat(80)}`,
      status: TaskStatus.PENDING,
    });
    await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: '빈 메모 업무',
      dueDate: sampleDueDate,
      memo: null,
      status: TaskStatus.PENDING,
    });

    const detailRequests: string[] = [];
    const onRequest = (request: Request) => {
      const { pathname } = new URL(request.url());
      if (request.method() === 'GET' && /^\/api\/tasks\/[^/]+$/.test(pathname)) {
        detailRequests.push(pathname);
      }
    };
    page.on('request', onRequest);

    try {
      await page.setViewportSize({ width: 1280, height: 800 });
      await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);

      const shortCard = page.locator('article').filter({
        has: page.getByRole('heading', { name: fixtures.tasks.pendingForB.title, exact: true }),
      });
      const longCard = page.locator('article').filter({
        has: page.getByRole('heading', { name: '긴 메모 업무', exact: true }),
      });
      const emptyCard = page.locator('article').filter({
        has: page.getByRole('heading', { name: '빈 메모 업무', exact: true }),
      });

      await expect(shortCard).toBeVisible();
      await expect(longCard).toBeVisible();
      await expect(emptyCard).toBeVisible();

      // N+1 차단 검증
      expect(detailRequests).toHaveLength(0);

      // 빈 메모 안내 문구 표시 및 긴 메모 내부 스크롤 가능 확인
      await expect(shortCard.getByTestId('task-memo-box')).toBeVisible();
      await expect(shortCard).toContainText(fixtures.tasks.pendingForB.memo ?? '');
      await expect(emptyCard.getByTestId('task-memo-box')).toContainText('등록된 메모가 없습니다.');

      const longMemoScrollablePc = await longCard.getByTestId('task-memo-box').evaluate((el) => {
        return el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth + 1;
      });
      expect(longMemoScrollablePc).toBe(true);

      const pcNoOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(pcNoOverflow).toBe(true);

      // 모바일(390×844) 뷰포트 검증
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(longCard).toBeVisible();

      const mobileNoOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(mobileNoOverflow).toBe(true);
      expect(detailRequests).toHaveLength(0);
    } finally {
      page.off('request', onRequest);
    }
  });
});
