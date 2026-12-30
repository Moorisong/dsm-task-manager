/**
 * 시나리오 ID: E04 (불확실성·재조회 실패 방어)
 * 검증 내용: 카드 A 상태 변경 응답 유실 시 카드 A만 비활성·재조회 요구(타 카드 활성 유지),
 *           재조회 실패 시 경고·비활성 유지 및 재조회 성공 후 복구,
 *           수정 409 후 최신 조회 실패 시 저장 비활성 유지(입력 보존) 및 최신 확인 후 저장 성공.
 * 예상 결과: 서버 최신 상태 확인 전 무단 변경·덮어쓰기가 차단되고 재조회 성공 후에만 복구된다.
 */
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

import { toDateOnlyString } from '../support/date';
import {
  apiGetTasks,
  apiPatchTask,
  disconnectE2eDatabase,
  E2E_PASSWORD,
  E2E_USERNAMES,
  extractTaskDetailFromResponse,
  loginAs,
  resetAndSeedE2eFixtures,
  type E2eFixtures,
} from './helpers';

const STALE_WARNING = '최신 정보 확인에 실패했습니다. 최신 정보를 다시 조회한 뒤 변경할 수 있습니다.';
const UNCONFIRMED_STATUS = '상태 확인을 위해 최신 내용을 다시 조회해 주세요.';
const REFRESH_BUTTON = '최신 내용 다시 조회';
const APPLY_LATEST_BUTTON = '최신 버전 기준으로 다시 제출 준비';
const INTERNAL_ERR = { code: 'INTERNAL_ERROR', message: '서버 오류' };

function getTaskCard(page: Page, title: string): Locator {
  return page.locator('article').filter({
    has: page.getByRole('heading', { name: title, exact: true }),
  });
}

async function routeGetFailOnce(page: Page, taskId: string, message: string): Promise<() => number> {
  let attempt = 0;
  await page.route(`**/api/tasks/${taskId}`, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    attempt += 1;
    if (attempt === 1) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ ...INTERNAL_ERR, message }),
      });
      return;
    }
    await route.continue();
  });
  return () => attempt;
}

async function bumpTaskInOtherSession(
  browser: Browser,
  taskId: string,
  version: number,
  assigneeId: string,
  dueDate: string,
  title: string,
  memo: string,
): Promise<void> {
  const otherContext = await browser.newContext();
  try {
    const otherPage = await otherContext.newPage();
    await loginAs(otherPage, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    const patchRes = await apiPatchTask(otherPage, taskId, {
      title,
      assigneeId,
      dueDate,
      memo,
      version,
    });
    expect(patchRes.status).toBe(200);
    expect(extractTaskDetailFromResponse(patchRes.data)?.version).toBe(version + 1);
  } finally {
    await otherContext.close();
  }
}

test.describe('E04 불확실성·재조회 실패 방어', () => {
  let fixtures: E2eFixtures;

  test.beforeEach(async () => {
    fixtures = await resetAndSeedE2eFixtures();
  });
  test.afterAll(async () => {
    await disconnectE2eDatabase();
  });

  test('카드 A 상태 변경 응답 유실 후 해당 카드만 비활성·재조회 실패 경고 및 복구', async ({ page }) => {
    const target = fixtures.tasks.pendingForB;
    const other = fixtures.tasks.pendingForC;
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);

    const cardA = getTaskCard(page, target.title);
    const cardB = getTaskCard(page, other.title);
    const startButtonA = cardA.getByRole('button', { name: '진행 시작' });
    const startButtonB = cardB.getByRole('button', { name: '진행 시작' });
    await expect(startButtonA).toBeEnabled();
    await expect(startButtonB).toBeEnabled();

    await page.route(`**/api/tasks/${target.id}/status`, (route) => route.abort('failed'));
    const getAttempts = await routeGetFailOnce(page, target.id, '재조회 오류');

    await startButtonA.click();
    await expect(startButtonA).toBeDisabled();
    await expect(cardA.getByText(UNCONFIRMED_STATUS)).toBeVisible();
    // 다른 카드의 상태 변경 버튼은 정상 활성 유지
    await expect(startButtonB).toBeEnabled();

    await cardA.getByRole('button', { name: REFRESH_BUTTON }).first().click();
    await expect(cardA.getByText(STALE_WARNING)).toBeVisible();
    await expect(cardA).toContainText(target.memo ?? '');
    await expect(startButtonA).toBeDisabled();
    await expect(startButtonB).toBeEnabled();

    await cardA.getByRole('button', { name: REFRESH_BUTTON }).first().click();
    await expect(cardA.getByText(STALE_WARNING)).toBeHidden();
    await expect(startButtonA).toBeEnabled();
    expect(getAttempts()).toBe(2);
  });

  test('수정 409 후 최신 조회 실패 시 저장 비활성 유지 및 최신 확인 후 저장 성공', async ({ page, browser }) => {
    const target = fixtures.tasks.pendingForB;
    const myTitle = '수정 보존 제목';
    const myMemo = '수정 보존 메모';
    const otherTitle = '선행 변경 제목';

    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    const card = getTaskCard(page, target.title);
    await card.getByRole('button', { name: `${target.title} 수정` }).click();

    const editDialog = page.getByRole('dialog', { name: '업무 수정' });
    await expect(editDialog).toBeVisible();
    await editDialog.getByLabel('업무명 *').fill(myTitle);
    await editDialog.getByLabel('메모').fill(myMemo);
    await bumpTaskInOtherSession(
      browser,
      target.id,
      target.version,
      fixtures.userB.id,
      toDateOnlyString(target.dueDate),
      otherTitle,
      '선행 변경 메모',
    );
    const getAttempts = await routeGetFailOnce(page, target.id, '최신 조회 실패');

    const saveButton = editDialog.getByRole('button', { name: '저장' });
    await saveButton.click();
    await expect(editDialog.getByRole('alert')).toContainText('최신 상태를 다시 확인해 주세요.');
    await expect(saveButton).toBeDisabled();
    await expect(editDialog.getByLabel('업무명 *')).toHaveValue(myTitle);
    await expect(editDialog.getByLabel('메모')).toHaveValue(myMemo);

    await editDialog.getByRole('button', { name: '최신 상태 확인' }).click();
    const conflictAlert = editDialog.getByRole('alert');
    await expect(conflictAlert).toContainText('서버 최신 내용 (v1)');
    await expect(conflictAlert).toContainText(otherTitle);
    await expect(saveButton).toBeDisabled();

    await conflictAlert.getByRole('button', { name: APPLY_LATEST_BUTTON }).click();
    await expect(saveButton).toBeEnabled();
    await saveButton.click();
    await expect(page.getByText('업무가 수정되었습니다.')).toBeVisible();
    await expect(getTaskCard(page, myTitle)).toBeVisible();

    expect(getAttempts()).toBe(2);
    const updated = (await apiGetTasks(page)).find((task) => task.id === target.id);
    expect(updated?.title).toBe(myTitle);
    expect(updated?.version).toBe(2);
  });
});
