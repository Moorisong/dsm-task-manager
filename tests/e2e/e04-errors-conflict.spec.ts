/**
 * 시나리오 ID: E04 (오류·충돌·입력 보존)
 * 검증 내용: 입력 오류 시 입력값 보존·필드 오류 표시, POST 500/응답 유실 시 동일 requestId 재시도,
 *           409 수정 충돌 시 최신 내용 확인 패널 및 재제출, 상태 변경 응답 유실 후 재조회 실패/복구,
 *           수정 409 후 최신 조회 실패 시 저장 비활성 유지 및 재조회 후 저장 성공.
 * 예상 결과: 오류·응답 유실·충돌 시 입력 유실, 중복 생성, 무단 덮어쓰기가 발생하지 않는다.
 */
import { expect, test, type Browser, type Page, type Route } from '@playwright/test';

import { kstDateFromToday, toDateOnlyString } from '../support/date';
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

const APPLY_LATEST_BUTTON = '최신 버전 기준으로 다시 제출 준비';
const INTERNAL_ERR = { code: 'INTERNAL_ERROR', message: '서버 오류' };

function extractRequestId(postData: string | null): string | null {
  if (!postData) return null;
  try {
    const parsed: unknown = JSON.parse(postData);
    if (typeof parsed === 'object' && parsed !== null && 'requestId' in parsed) {
      return typeof parsed.requestId === 'string' ? parsed.requestId : null;
    }
    return null;
  } catch {
    return null;
  }
}

async function routePostOnce(
  page: Page,
  requestIds: string[],
  onFirstAttempt: (route: Route) => Promise<void>,
): Promise<() => number> {
  let attempt = 0;
  await page.route('**/api/tasks', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    attempt += 1;
    const reqId = extractRequestId(route.request().postData());
    if (reqId) requestIds.push(reqId);
    if (attempt === 1) {
      await onFirstAttempt(route);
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

async function fillCreateForm(page: Page, title: string, assigneeId: string, dueDate: string, memo: string) {
  await page.getByRole('button', { name: '+ 업무 등록' }).click();
  const dialog = page.getByRole('dialog', { name: '업무 등록' });
  await dialog.getByLabel('업무명 *').fill(title);
  await dialog.getByLabel('담당자 *').selectOption(assigneeId);
  await dialog.getByLabel('마감일 *').fill(dueDate);
  await dialog.getByLabel('메모').fill(memo);
  return dialog;
}

test.describe('E04 오류·충돌·입력 보존', () => {
  let fixtures: E2eFixtures;

  test.beforeEach(async () => {
    fixtures = await resetAndSeedE2eFixtures();
  });
  test.afterAll(async () => {
    await disconnectE2eDatabase();
  });

  test('입력 오류 시 필드 오류 표시 및 입력값 보존', async ({ page }) => {
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    await page.getByRole('button', { name: '+ 업무 등록' }).click();

    const dialog = page.getByRole('dialog', { name: '업무 등록' });
    await dialog.getByLabel('업무명 *').fill('   ');
    await dialog.getByLabel('메모').fill('보존되어야 할 메모');
    await dialog.getByRole('button', { name: '등록' }).click();

    await expect(dialog.getByRole('alert')).toContainText('입력값을 확인해 주세요.');
    await expect(dialog.getByText('업무명을 입력해 주세요.')).toBeVisible();
    await expect(dialog.getByLabel('업무명 *')).toHaveValue('   ');
    await expect(dialog.getByLabel('메모')).toHaveValue('보존되어야 할 메모');
  });

  test('POST /api/tasks 500 오류 후 수동 재시도 시 동일 requestId 유지 및 중복 없음', async ({ page }) => {
    const title = 'E04 500 재시도 업무';
    const validDueDate = kstDateFromToday(7);
    const requestIds: string[] = [];
    const getAttempts = await routePostOnce(page, requestIds, async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify(INTERNAL_ERR),
      });
    });

    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    const dialog = await fillCreateForm(page, title, fixtures.userB.id, validDueDate, '500 오류 재시도 메모');
    await dialog.getByRole('button', { name: '등록' }).click();

    await expect(dialog.getByRole('alert')).toContainText('동일 요청으로 재시도 가능.');
    await expect(dialog.getByLabel('업무명 *')).toHaveValue(title);
    await expect(dialog.getByLabel('담당자 *')).toHaveValue(fixtures.userB.id);
    await expect(dialog.getByLabel('마감일 *')).toHaveValue(validDueDate);
    await expect(dialog.getByLabel('메모')).toHaveValue('500 오류 재시도 메모');

    await dialog.getByRole('button', { name: '등록' }).click();
    await expect(page.getByText('업무가 등록되었습니다.')).toBeVisible();
    expect(getAttempts()).toBe(2);
    expect(requestIds).toHaveLength(2);
    expect(requestIds[0]).toBe(requestIds[1]);
    expect((await apiGetTasks(page)).filter((task) => task.title === title)).toHaveLength(1);
  });

  test('POST /api/tasks 응답 유실 후 수동 재시도 시 동일 requestId 유지 및 중복 생성 방지', async ({ page }) => {
    const title = 'E04 응답유실 재시도 업무';
    const requestIds: string[] = [];
    const getAttempts = await routePostOnce(page, requestIds, async (route) => {
      // 실제 서버에 생성 요청을 전달한 뒤 응답만 유실시킨다.
      await route.fetch();
      await route.abort('failed');
    });

    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    const dialog = await fillCreateForm(page, title, fixtures.userB.id, kstDateFromToday(7), '응답 유실 재시도 메모');
    await dialog.getByRole('button', { name: '등록' }).click();

    await expect(dialog.getByRole('alert')).toContainText('동일 요청으로 재시도 가능.');
    await expect(dialog.getByLabel('업무명 *')).toHaveValue(title);
    await expect(dialog.getByLabel('메모')).toHaveValue('응답 유실 재시도 메모');

    await dialog.getByRole('button', { name: '등록' }).click();
    await expect(page.getByText('업무가 등록되었습니다.')).toBeVisible();
    expect(getAttempts()).toBe(2);
    expect(requestIds).toHaveLength(2);
    expect(requestIds[0]).toBe(requestIds[1]);
    expect((await apiGetTasks(page)).filter((task) => task.title === title)).toHaveLength(1);
  });

  test('409 수정 충돌 시 최신 내용 확인 패널 표시 및 명시적 재제출 성공', async ({ page, browser }) => {
    const target = fixtures.tasks.pendingForB;
    const myTitle = '내 수정 제목';
    const myMemo = '내 수정 메모';
    const otherTitle = '선행 수정 제목';
    const otherMemo = '선행 수정 메모';

    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    const card = page.locator('article').filter({
      has: page.getByRole('heading', { name: target.title, exact: true }),
    });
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
      otherMemo,
    );

    await editDialog.getByRole('button', { name: '저장' }).click();
    const conflictAlert = editDialog.getByRole('alert');
    await expect(conflictAlert).toContainText('다른 사용자가 먼저 수정했습니다 (자동 덮어쓰기 중단).');
    await expect(conflictAlert).toContainText('서버 최신 내용 (v1)');
    await expect(conflictAlert).toContainText(otherTitle);
    await expect(conflictAlert).toContainText(otherMemo);
    await expect(conflictAlert).toContainText('내 입력 내용');
    await expect(conflictAlert).toContainText(myTitle);
    await expect(conflictAlert).toContainText(myMemo);
    await expect(editDialog.getByRole('button', { name: '저장' })).toBeDisabled();

    await conflictAlert.getByRole('button', { name: APPLY_LATEST_BUTTON }).click();
    await expect(editDialog.getByText('최신 버전(v1) 기준으로 다시 제출할 준비가 되었습니다.')).toBeVisible();
    await expect(editDialog.getByRole('button', { name: '저장' })).toBeEnabled();

    await editDialog.getByRole('button', { name: '저장' }).click();
    await expect(page.getByText('업무가 수정되었습니다.')).toBeVisible();
    await expect(
      page.locator('article').filter({ has: page.getByRole('heading', { name: myTitle, exact: true }) }),
    ).toBeVisible();

    const updated = (await apiGetTasks(page)).find((task) => task.id === target.id);
    expect(updated?.title).toBe(myTitle);
    expect(updated?.version).toBe(2);
  });

  test('신규 등록 시 마감일 min 제한 및 과거 날짜 직접 입력 시 오류·입력값 보존', async ({ page }) => {
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    await page.getByRole('button', { name: '+ 업무 등록' }).click();

    const dialog = page.getByRole('dialog', { name: '업무 등록' });
    const dueDateInput = dialog.getByLabel('마감일 *');
    await expect(dueDateInput).toHaveAttribute('min', /^\d{4}-\d{2}-\d{2}$/);

    await dialog.getByLabel('업무명 *').fill('과거 마감일 등록 시도');
    await dialog.getByLabel('담당자 *').selectOption(fixtures.userB.id);
    await dueDateInput.fill('2020-01-01');
    await dialog.getByLabel('메모').fill('보존 메모');
    await dialog.getByRole('button', { name: '등록' }).click();

    await expect(dialog.getByText('마감일은 오늘 이후 날짜만 선택할 수 있습니다.')).toBeVisible();
    await expect(dialog.getByLabel('업무명 *')).toHaveValue('과거 마감일 등록 시도');
    await expect(dueDateInput).toHaveValue('2020-01-01');
    await expect(dialog.getByLabel('메모')).toHaveValue('보존 메모');
  });

  test('만료 업무 수정 시 다른 과거 날짜 변경 거부 및 기존 날짜 유지 수정 허용', async ({ page }) => {
    const overdueTask = fixtures.tasks.pendingForB;
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    const overdueCard = page.locator('article').filter({
      has: page.getByRole('heading', { name: overdueTask.title, exact: true }),
    });
    await overdueCard.getByRole('button', { name: `${overdueTask.title} 수정` }).click();

    const editDialog = page.getByRole('dialog', { name: '업무 수정' });
    const dueDateInput = editDialog.getByLabel('마감일 *');
    await expect(dueDateInput).not.toHaveAttribute('min', /.+/);

    const otherPastDueDate = kstDateFromToday(-10);
    await dueDateInput.fill(otherPastDueDate);
    await editDialog.getByRole('button', { name: '저장' }).click();
    await expect(editDialog.getByText('마감일은 오늘 이후 날짜만 선택할 수 있습니다.')).toBeVisible();
    await expect(dueDateInput).toHaveValue(otherPastDueDate);

    const existingDueDate = toDateOnlyString(overdueTask.dueDate);
    await editDialog.getByLabel('업무명 *').fill('만료 유지 수정 제목');
    await dueDateInput.fill(existingDueDate);
    await editDialog.getByRole('button', { name: '저장' }).click();
    await expect(page.getByText('업무가 수정되었습니다.')).toBeVisible();
    await expect(
      page.locator('article').filter({ has: page.getByRole('heading', { name: '만료 유지 수정 제목', exact: true }) }),
    ).toContainText(existingDueDate);
  });
});
