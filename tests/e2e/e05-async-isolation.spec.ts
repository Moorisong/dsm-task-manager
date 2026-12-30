/**
 * 시나리오 ID: E05 (비동기·UI 격리)
 * 검증 내용: 느린 필터 조회 경쟁 방어, 저장 버튼 연속 클릭 중복 방지, 대시보드 이동 후 필터 유지,
 *           카드 A 상태 변경 PATCH 지연 중 카드 B 미오염 및 카드 A만 상태 갱신.
 * 예상 결과: 지연 응답 덮어쓰기, 중복 저장, 타 카드 상태 오염, 필터 유실이 발생하지 않는다.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { kstDateFromToday } from '../support/date';
import {
  apiGetTasks,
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

function getTaskCard(page: Page, title: string): Locator {
  return page.locator('article').filter({
    has: page.getByRole('heading', { name: title, exact: true }),
  });
}

test.describe('E05 비동기·UI 상태 격리', () => {
  let fixtures: E2eFixtures;

  test.beforeEach(async () => {
    fixtures = await resetAndSeedE2eFixtures();
  });

  test.afterAll(async () => {
    await disconnectE2eDatabase();
  });

  test('느린 B 조회(800ms)와 빠른 C 조회(50ms) 전환 시 늦은 응답이 C 목록을 덮어쓰지 않음', async ({ page }) => {
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);

    await page.route('**/api/tasks*', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue();
        return;
      }

      const assigneeId = new URL(route.request().url()).searchParams.get('assigneeId');
      const waitMs = assigneeId === fixtures.userB.id ? 800 : assigneeId === fixtures.userC.id ? 50 : 0;
      if (waitMs === 0) {
        await route.continue();
        return;
      }

      const response = await route.fetch();
      await delay(waitMs);
      try {
        await route.fulfill({ response });
      } catch {
        // 클라이언트 AbortController에 의해 요청이 취소된 경우 무시
      }
    });

    const filterSelect = page.getByLabel('담당자');
    const bRequestPromise = page.waitForRequest(
      (req) => req.method() === 'GET' && req.url().includes(`assigneeId=${fixtures.userB.id}`),
    );
    await filterSelect.selectOption(fixtures.userB.id);
    await bRequestPromise;
    await filterSelect.selectOption(fixtures.userC.id);

    await page.waitForURL(new RegExp(`/tasks\\?assigneeId=${fixtures.userC.id}`));
    await expect(getTaskCard(page, 'C 미진행')).toBeVisible();
    await expect(getTaskCard(page, 'B 미진행')).toHaveCount(0);

    await delay(1_000);
    await expect(filterSelect).toHaveValue(fixtures.userC.id);
    await expect(getTaskCard(page, 'C 미진행')).toBeVisible();
    await expect(getTaskCard(page, 'B 미진행')).toHaveCount(0);
  });

  test('저장 버튼 연속 클릭 시 POST /api/tasks 요청 1회만 전송', async ({ page }) => {
    const title = 'E05 중복 클릭 방지 업무';
    let postCount = 0;

    await page.route('**/api/tasks', async (route) => {
      if (route.request().method() === 'POST') {
        postCount += 1;
        await delay(300);
      }
      await route.continue();
    });

    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    await page.getByRole('button', { name: '+ 업무 등록' }).click();

    const dialog = page.getByRole('dialog', { name: '업무 등록' });
    await dialog.getByLabel('업무명 *').fill(title);
    await dialog.getByLabel('담당자 *').selectOption(fixtures.userB.id);
    await dialog.getByLabel('마감일 *').fill(kstDateFromToday(7));

    // submit 버튼 빠른 연속 클릭 + DOM 클릭 이벤트로 ref 가드까지 검증
    await dialog.getByRole('button', { name: '등록' }).evaluate((button) => {
      if (button instanceof HTMLButtonElement) {
        button.click();
        button.click();
        button.click();
      }
    });

    await expect(page.getByText('업무가 등록되었습니다.')).toBeVisible();
    expect(postCount).toBe(1);

    const tasks = await apiGetTasks(page);
    expect(tasks.filter((task) => task.title === title)).toHaveLength(1);
  });

  test('대시보드 이동 후 뒤로가기 시 필터 상태 유지', async ({ page }) => {
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);

    const filterSelect = page.getByLabel('담당자');
    await filterSelect.selectOption(fixtures.userB.id);
    await page.waitForURL(new RegExp(`/tasks\\?assigneeId=${fixtures.userB.id}`));
    await expect(getTaskCard(page, 'B 미진행')).toBeVisible();
    await expect(getTaskCard(page, 'C 미진행')).toHaveCount(0);

    await page.getByRole('link', { name: '대시보드' }).click();
    await page.waitForURL(/\/dashboard$/);
    await page.goBack();

    await page.waitForURL(new RegExp(`/tasks\\?assigneeId=${fixtures.userB.id}`));
    await expect(filterSelect).toHaveValue(fixtures.userB.id);
    await expect(getTaskCard(page, 'B 미진행')).toBeVisible();
    await expect(getTaskCard(page, 'C 미진행')).toHaveCount(0);
  });

  test('카드 A 상태 변경 PATCH 지연(400ms) 중 카드 B 미오염 및 카드 A만 상태 갱신', async ({ page }) => {
    const taskA = fixtures.tasks.pendingForB;
    const taskB = fixtures.tasks.pendingForC;

    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);

    await page.route(`**/api/tasks/${taskA.id}/status`, async (route) => {
      if (route.request().method() !== 'PATCH') {
        await route.continue();
        return;
      }
      const response = await route.fetch();
      await delay(400);
      try {
        await route.fulfill({ response });
      } catch {
        // 응답 전달 전 페이지 종료 시 무시
      }
    });

    const cardA = getTaskCard(page, taskA.title);
    const cardB = getTaskCard(page, taskB.title);
    await expect(cardA.getByRole('button', { name: '진행 시작' })).toBeEnabled();
    await expect(cardB.getByRole('button', { name: '진행 시작' })).toBeEnabled();

    const patchRequestPromise = page.waitForRequest(
      (req) => req.method() === 'PATCH' && new URL(req.url()).pathname === `/api/tasks/${taskA.id}/status`,
    );
    const patchResponsePromise = page.waitForResponse(
      (res) => res.request().method() === 'PATCH' && new URL(res.url()).pathname === `/api/tasks/${taskA.id}/status`,
    );

    await cardA.getByRole('button', { name: '진행 시작' }).click();
    await patchRequestPromise;

    // A 요청 진행 중에도 B 버튼은 차단되지 않고 메모도 섞이지 않음
    await expect(cardA.getByRole('button', { name: '처리 중...' })).toBeDisabled();
    await expect(cardB.getByRole('button', { name: '진행 시작' })).toBeEnabled();
    await expect(cardB).toContainText(taskB.memo ?? '');
    await expect(cardB).not.toContainText(taskA.memo ?? '');

    await patchResponsePromise;
    await expect(cardA).toContainText('진행중');
    await expect(cardA.getByRole('button', { name: '완료' })).toBeVisible();
    await expect(cardB).toContainText('미진행');
    await expect(cardB.getByRole('button', { name: '진행 시작' })).toBeEnabled();
  });
});
