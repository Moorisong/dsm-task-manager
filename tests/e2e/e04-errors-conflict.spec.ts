/**
 * 시나리오 ID: E04 (오류·충돌·입력 보존)
 * 검증 내용: 입력 오류 시 입력값 보존·필드 오류 표시, POST /api/tasks 500/응답 유실 시 입력 보존 및
 *           수동 재시도 시 동일 requestId 유지로 중복 생성 방지, 409 수정 충돌 시 최신 내용 확인 패널
 *           표시(자동 덮어쓰기 금지) → 명시적 버튼 클릭 후 재제출 성공.
 * 예상 결과: 오류·응답 유실·충돌 상황에서도 사용자 입력이 유실되거나 중복/무단 덮어쓰기가 발생하지 않는다.
 */
import { expect, test } from '@playwright/test';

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

function extractRequestId(postData: string | null): string | null {
  if (!postData) {
    return null;
  }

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
    const requestIds: string[] = [];
    let attempt = 0;

    await page.route('**/api/tasks', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue();
        return;
      }

      attempt += 1;
      const reqId = extractRequestId(route.request().postData());
      if (reqId) {
        requestIds.push(reqId);
      }

      if (attempt === 1) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'INTERNAL_ERROR', message: '서버 오류' }),
        });
        return;
      }

      await route.continue();
    });

    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    await page.getByRole('button', { name: '+ 업무 등록' }).click();

    const dialog = page.getByRole('dialog', { name: '업무 등록' });
    await dialog.getByLabel('업무명 *').fill(title);
    await dialog.getByLabel('담당자 *').selectOption(fixtures.userB.id);
    await dialog.getByLabel('마감일 *').fill('2026-12-31');
    await dialog.getByLabel('메모').fill('500 오류 재시도 메모');
    await dialog.getByRole('button', { name: '등록' }).click();

    await expect(dialog.getByRole('alert')).toContainText('동일 요청으로 재시도 가능.');
    await expect(dialog.getByLabel('업무명 *')).toHaveValue(title);
    await expect(dialog.getByLabel('담당자 *')).toHaveValue(fixtures.userB.id);
    await expect(dialog.getByLabel('마감일 *')).toHaveValue('2026-12-31');
    await expect(dialog.getByLabel('메모')).toHaveValue('500 오류 재시도 메모');

    await dialog.getByRole('button', { name: '등록' }).click();
    await expect(page.getByText('업무가 등록되었습니다.')).toBeVisible();
    expect(attempt).toBe(2);
    expect(requestIds).toHaveLength(2);
    expect(requestIds[0]).toBe(requestIds[1]);

    const tasks = await apiGetTasks(page);
    expect(tasks.filter((task) => task.title === title)).toHaveLength(1);
  });

  test('POST /api/tasks 응답 유실 후 수동 재시도 시 동일 requestId 유지 및 중복 생성 방지', async ({ page }) => {
    const title = 'E04 응답유실 재시도 업무';
    const requestIds: string[] = [];
    let attempt = 0;

    await page.route('**/api/tasks', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue();
        return;
      }

      attempt += 1;
      const reqId = extractRequestId(route.request().postData());
      if (reqId) {
        requestIds.push(reqId);
      }

      if (attempt === 1) {
        // 실제 서버에 생성 요청을 전달한 뒤 응답만 유실시킨다.
        await route.fetch();
        await route.abort('failed');
        return;
      }

      await route.continue();
    });

    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    await page.getByRole('button', { name: '+ 업무 등록' }).click();

    const dialog = page.getByRole('dialog', { name: '업무 등록' });
    await dialog.getByLabel('업무명 *').fill(title);
    await dialog.getByLabel('담당자 *').selectOption(fixtures.userB.id);
    await dialog.getByLabel('마감일 *').fill('2026-12-31');
    await dialog.getByLabel('메모').fill('응답 유실 재시도 메모');
    await dialog.getByRole('button', { name: '등록' }).click();

    await expect(dialog.getByRole('alert')).toContainText('동일 요청으로 재시도 가능.');
    await expect(dialog.getByLabel('업무명 *')).toHaveValue(title);
    await expect(dialog.getByLabel('메모')).toHaveValue('응답 유실 재시도 메모');

    await dialog.getByRole('button', { name: '등록' }).click();
    await expect(page.getByText('업무가 등록되었습니다.')).toBeVisible();
    expect(attempt).toBe(2);
    expect(requestIds).toHaveLength(2);
    expect(requestIds[0]).toBe(requestIds[1]);

    const tasks = await apiGetTasks(page);
    expect(tasks.filter((task) => task.title === title)).toHaveLength(1);
  });

  test('409 수정 충돌 시 최신 내용 확인 패널 표시(자동 덮어쓰기 금지) 및 명시적 재제출 성공', async ({
    page,
    browser,
  }) => {
    const targetTask = fixtures.tasks.pendingForB;
    const myTitle = '내 수정 제목';
    const myMemo = '내 수정 메모';
    const otherTitle = '선행 수정 제목';
    const otherMemo = '선행 수정 메모';

    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);

    // 수정 모달 열기 (초기 version 0)
    await page.getByRole('button', { name: `${targetTask.title} 수정` }).click();
    const editDialog = page.getByRole('dialog', { name: '업무 수정' });
    await expect(editDialog).toBeVisible();
    await editDialog.getByLabel('업무명 *').fill(myTitle);
    await editDialog.getByLabel('메모').fill(myMemo);

    // 별도 컨텍스트(다른 관리자 세션)로 먼저 수정해 version 1로 올린다.
    const otherContext = await browser.newContext();
    try {
      const otherPage = await otherContext.newPage();
      await loginAs(otherPage, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
      const patchRes = await apiPatchTask(otherPage, targetTask.id, {
        title: otherTitle,
        assigneeId: fixtures.userB.id,
        dueDate: '2026-12-25',
        memo: otherMemo,
        version: targetTask.version,
      });
      expect(patchRes.status).toBe(200);
      expect(extractTaskDetailFromResponse(patchRes.data)?.version).toBe(1);
    } finally {
      await otherContext.close();
    }

    // 기존 모달에서 저장 시도 → 409 충돌 → 최신 내용 확인 패널 표시 및 자동 덮어쓰기 금지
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

    // 명시적 버튼 클릭 후 재제출 준비 및 저장 성공
    await conflictAlert.getByRole('button', { name: '최신 버전 기준으로 다시 제출 준비' }).click();
    await expect(editDialog.getByText('최신 버전(v1) 기준으로 다시 제출할 준비가 되었습니다.')).toBeVisible();
    await expect(editDialog.getByRole('button', { name: '저장' })).toBeEnabled();

    await editDialog.getByRole('button', { name: '저장' }).click();
    await expect(page.getByText('업무가 수정되었습니다.')).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: myTitle })).toBeVisible();

    const tasks = await apiGetTasks(page);
    const updated = tasks.find((task) => task.id === targetTask.id);
    expect(updated?.title).toBe(myTitle);
    expect(updated?.version).toBe(2);
  });
});
