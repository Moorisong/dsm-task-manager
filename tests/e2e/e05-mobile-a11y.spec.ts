/**
 * 시나리오 ID: E05-MOBILE-A11Y (모바일 카드·단일 상세 요청·키보드 접근성)
 * 검증 내용: 모바일 뷰포트(390×844) 카드형 목록 표시·PC 테이블 숨김·가로 스크롤 없음·
 *           카드 펼침 시 GET /api/tasks/:id 단일 호출·접힘, PC(1280×800) 키보드 Enter 펼침/Space 접힘.
 * 예상 결과: 반응형 레이아웃이 깨지지 않고, 상세 요청 중복이 없으며, 키보드만으로 펼침/접힘이 동작한다.
 */
import { expect, test, type Request } from '@playwright/test';

import {
  disconnectE2eDatabase,
  E2E_PASSWORD,
  E2E_USERNAMES,
  loginAs,
  resetAndSeedE2eFixtures,
  type E2eFixtures,
} from './helpers';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

test.describe('E05 모바일 카드·단일 요청·키보드 접근성', () => {
  let fixtures: E2eFixtures;

  test.beforeEach(async () => {
    fixtures = await resetAndSeedE2eFixtures();
  });

  test.afterAll(async () => {
    await disconnectE2eDatabase();
  });

  test('모바일(390×844) 카드 목록 표시, 가로 스크롤 없음, 펼침 시 GET 상세 1회 호출', async ({ page }) => {
    const targetTask = fixtures.tasks.pendingForB;
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);

    await expect(page.locator('table')).toBeHidden();
    const card = page.locator('article').filter({
      has: page.getByRole('button', { name: targetTask.title, exact: true }),
    });
    await expect(card).toBeVisible();

    const noHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(noHorizontalOverflow).toBe(true);

    let detailRequestCount = 0;
    const onRequest = (request: Request) => {
      if (request.method() === 'GET' && new URL(request.url()).pathname === `/api/tasks/${targetTask.id}`) {
        detailRequestCount += 1;
      }
    };
    page.on('request', onRequest);

    try {
      const toggleButton = card.getByRole('button', { name: targetTask.title, exact: true });
      await toggleButton.click();
      await expect(toggleButton).toHaveAttribute('aria-expanded', 'true');

      const panel = card.getByRole('region', { name: `${targetTask.title} 상세 정보` });
      await expect(panel).toBeVisible();
      await expect(panel).toContainText('미진행');
      await expect(panel).toContainText(targetTask.memo ?? '');

      const noOverflowExpanded = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(noOverflowExpanded).toBe(true);

      await delay(150);
      expect(detailRequestCount).toBe(1);

      await toggleButton.click();
      await expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
      await expect(panel).toBeHidden();
    } finally {
      page.off('request', onRequest);
    }
  });

  test('PC(1280×800) 키보드 포커스 후 Enter로 펼침, Space로 접힘', async ({ page }) => {
    const targetTask = fixtures.tasks.pendingForB;
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);

    const table = page.getByRole('table');
    await expect(table).toBeVisible();

    const toggleButton = table.getByRole('button', { name: targetTask.title, exact: true });
    await toggleButton.focus();
    await expect(toggleButton).toBeFocused();
    await expect(toggleButton).toHaveAttribute('aria-expanded', 'false');

    await page.keyboard.press('Enter');
    await expect(toggleButton).toHaveAttribute('aria-expanded', 'true');

    const panel = table.getByRole('region', { name: `${targetTask.title} 상세 정보` });
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(targetTask.memo ?? '');

    await page.keyboard.press('Space');
    await expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
    await expect(panel).toBeHidden();
  });
});
