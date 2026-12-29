/**
 * 시나리오 ID: E05 (비동기·UI 격리)
 * 검증 내용: 느린 조회(800ms)와 빠른 조회(50ms) 경쟁 시 최신 응답만 반영,
 *           저장 버튼 연속 클릭 시 POST 요청 1회만 전송, 상세 모달 열고 닫기/화면 전환 후
 *           필터 등 무관한 UI 상태 유지.
 * 예상 결과: 지연 응답 덮어쓰기, 중복 저장, UI 상태 유실이 발생하지 않는다.
 */
import { expect, test } from '@playwright/test';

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

      const url = new URL(route.request().url());
      const assigneeId = url.searchParams.get('assigneeId');

      if (assigneeId === fixtures.userB.id) {
        const response = await route.fetch();
        await delay(800);
        try {
          await route.fulfill({ response });
        } catch {
          // 클라이언트 AbortController에 의해 요청이 취소된 경우 무시
        }
        return;
      }

      if (assigneeId === fixtures.userC.id) {
        const response = await route.fetch();
        await delay(50);
        try {
          await route.fulfill({ response });
        } catch {
          // 클라이언트 AbortController에 의해 요청이 취소된 경우 무시
        }
        return;
      }

      await route.continue();
    });

    const filterSelect = page.getByLabel('담당자');
    const bRequestPromise = page.waitForRequest(
      (req) => req.method() === 'GET' && req.url().includes(`assigneeId=${fixtures.userB.id}`),
    );
    await filterSelect.selectOption(fixtures.userB.id);
    await bRequestPromise;
    await filterSelect.selectOption(fixtures.userC.id);

    await page.waitForURL(new RegExp(`/tasks\\?assigneeId=${fixtures.userC.id}`));
    await expect(page.getByRole('button', { name: 'C 미진행', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'B 미진행', exact: true })).toHaveCount(0);

    // 지연된 B 응답(800ms)이 도착할 시간을 충분히 경과한 뒤에도 C 목록 유지 확인
    await delay(1_000);
    await expect(filterSelect).toHaveValue(fixtures.userC.id);
    await expect(page.getByRole('button', { name: 'C 미진행', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'B 미진행', exact: true })).toHaveCount(0);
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
    await dialog.getByLabel('마감일 *').fill('2026-12-31');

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

  test('상세 모달 열고 닫기 및 화면 전환 뒤로가기 후 필터 상태 유지', async ({ page }) => {
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);

    const filterSelect = page.getByLabel('담당자');
    await filterSelect.selectOption(fixtures.userB.id);
    await page.waitForURL(new RegExp(`/tasks\\?assigneeId=${fixtures.userB.id}`));
    await expect(page.getByRole('button', { name: 'B 미진행', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'C 미진행', exact: true })).toHaveCount(0);

    // 상세 모달 열기/닫기 후 필터 유지
    await page.getByRole('button', { name: 'B 미진행', exact: true }).click();
    const detailDialog = page.getByRole('dialog', { name: '업무 상세' });
    await expect(detailDialog).toBeVisible();
    await detailDialog.getByRole('button', { name: '닫기', exact: true }).first().click();
    await expect(detailDialog).toBeHidden();

    await expect(page).toHaveURL(new RegExp(`/tasks\\?assigneeId=${fixtures.userB.id}`));
    await expect(filterSelect).toHaveValue(fixtures.userB.id);
    await expect(page.getByRole('button', { name: 'B 미진행', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'C 미진행', exact: true })).toHaveCount(0);

    // 대시보드 이동 후 뒤로가기 시 필터 상태 유지
    await page.getByRole('link', { name: '대시보드' }).click();
    await page.waitForURL(/\/dashboard$/);
    await page.goBack();

    await page.waitForURL(new RegExp(`/tasks\\?assigneeId=${fixtures.userB.id}`));
    await expect(filterSelect).toHaveValue(fixtures.userB.id);
    await expect(page.getByRole('button', { name: 'B 미진행', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'C 미진행', exact: true })).toHaveCount(0);
  });
});
