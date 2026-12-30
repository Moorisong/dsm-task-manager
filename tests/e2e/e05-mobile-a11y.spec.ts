/**
 * 시나리오 ID: E05-MOBILE-A11Y (모바일 카드·N+1 차단·메모 스크롤 정책)
 * 검증 내용: 목록 진입 시 GET /api/tasks/:id 호출 0회(N+1 차단),
 *           짧은·긴·빈 메모 카드 표시 정책(기본 2줄 미리보기, 빈 메모 한 줄, 펼치기·접기 및 내부 스크롤),
 *           모바일(390×844) 및 PC(1280×800) 뷰포트에서 가로 스크롤 없음.
 * 예상 결과: 반응형 카드 레이아웃이 깨지지 않고, N+1 요청이 없으며, 메모 펼치기·접기와 정렬 선택이 정확히 동작한다.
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

      // 빈 메모는 한 줄, 긴 메모는 기본 접힘 후 펼쳐서 스크롤할 수 있다.
      await expect(shortCard.getByTestId('task-memo-box')).toBeVisible();
      await expect(shortCard).toContainText(fixtures.tasks.pendingForB.memo ?? '');
      await expect(emptyCard.getByTestId('task-memo-box')).toContainText('등록된 메모가 없습니다.');

      const toggle = longCard.getByRole('button', { name: '펼치기' });
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(emptyCard.getByRole('button', { name: '펼치기' })).toHaveCount(0);
      const collapsedHeight = await longCard.getByTestId('task-memo-box').evaluate((el) => el.clientHeight);
      expect(collapsedHeight).toBeLessThanOrEqual(40);
      await toggle.click();
      await expect(longCard.getByRole('button', { name: '접기' })).toHaveAttribute('aria-expanded', 'true');
      await expect(shortCard.getByRole('button', { name: '펼치기' })).toHaveAttribute('aria-expanded', 'false');

      const longMemoScrollablePc = await longCard.getByTestId('task-memo-box').evaluate((el) => {
        return el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth + 1;
      });
      expect(longMemoScrollablePc).toBe(true);
      await longCard.getByRole('button', { name: '접기' }).click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');

      // 기본 마감일 정렬과 등록일 최신순 전환을 확인한다.
      await expect(page.getByLabel('정렬')).toHaveValue('dueDate');
      await expect(page.locator('article').first()).toContainText(fixtures.tasks.pendingForB.title);
      await page.getByLabel('정렬').selectOption('createdAt');
      await expect(page.getByLabel('정렬')).toHaveValue('createdAt');
      await page.getByLabel('정렬').selectOption('dueDate');

      const pcNoOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(pcNoOverflow).toBe(true);

      // 모바일(390×844) 뷰포트 검증
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(longCard).toBeVisible();
      await toggle.click();
      await expect(longCard.getByRole('button', { name: '접기' })).toHaveAttribute('aria-expanded', 'true');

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
