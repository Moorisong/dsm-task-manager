/**
 * 시나리오 ID: E06 (세션 만료·XSS 방어)
 * 검증 내용: 세션 쿠키 삭제/만료 후 목록·상세 API 호출 시 401 응답, 펼침 패널 내 세션 만료 안내와
 *           상단 재로그인 배너 즉시 가시성·로그인 이동 확인,
 *           XSS 형태 업무명·메모가 펼침 상세와 수정 폼에서 스크립트 실행 없이 순수 텍스트로만 표시되는지 검증.
 * 예상 결과: 401 시 펼침 패널과 상단 배너가 함께 안내되며, XSS 스크립트가 전혀 실행되지 않는다.
 */
import { expect, test } from '@playwright/test';
import { TaskStatus } from '@prisma/client';

import { createTaskFixture } from '../support/db';
import {
  disconnectE2eDatabase,
  E2E_PASSWORD,
  E2E_USERNAMES,
  loginAs,
  resetAndSeedE2eFixtures,
  type E2eFixtures,
} from './helpers';

const XSS_IMG_PAYLOAD = '<img src=x onerror="window.__xss=1">';
const XSS_SCRIPT_PAYLOAD = '<script>window.__xss=1</script>';
const SESSION_EXPIRED_MESSAGE = '세션이 만료되었습니다. 다시 로그인해 주세요.';

test.describe('E06 세션 만료·XSS 방어', () => {
  let fixtures: E2eFixtures;

  test.beforeEach(async () => {
    fixtures = await resetAndSeedE2eFixtures();
  });

  test.afterAll(async () => {
    await disconnectE2eDatabase();
  });

  test('세션 쿠키 삭제 후 목록·상세 API 401, 펼침 패널 안내 및 상단 배너 즉시 가시 확인', async ({ page, context }) => {
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    const table = page.getByRole('table');
    const targetToggle = table.getByRole('button', { name: 'B 미진행', exact: true });
    await expect(targetToggle).toBeVisible();

    // 세션 쿠키 삭제
    await context.clearCookies();

    // 목록 API 직접 호출 시 401 확인
    const listResponse = await page.request.get('/api/tasks');
    expect(listResponse.status()).toBe(401);

    // 업무 펼침 시도 시 상세 API 401 응답 및 펼침 패널/상단 배너 동시 가시 확인
    const detailResponsePromise = page.waitForResponse(
      (res) => res.url().includes(`/api/tasks/${fixtures.tasks.pendingForB.id}`) && res.status() === 401,
    );
    await targetToggle.click();
    await detailResponsePromise;

    await expect(targetToggle).toHaveAttribute('aria-expanded', 'true');
    const detailRegion = table.getByRole('region', { name: '업무 상세 정보', exact: true });
    await expect(detailRegion).toBeVisible();
    await expect(detailRegion).toContainText(SESSION_EXPIRED_MESSAGE);

    // 상세 모달이 없으므로 상단 재로그인 배너가 즉시 가시 상태여야 함
    const banner = page.getByRole('alert').filter({ has: page.getByRole('link', { name: '다시 로그인' }) });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(SESSION_EXPIRED_MESSAGE);

    // 다시 로그인 링크 이동 시 세션 만료 안내 표시
    await banner.getByRole('link', { name: '다시 로그인' }).click();
    await page.waitForURL(/\/login\?reason=session-expired$/);
    await expect(page.getByRole('alert').filter({ hasText: SESSION_EXPIRED_MESSAGE })).toBeVisible();
  });

  test('XSS 형태 업무명·메모가 펼침 상세와 수정 폼에서 스크립트 실행 없이 순수 텍스트로 표시', async ({ page }) => {
    await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: XSS_IMG_PAYLOAD,
      dueDate: '2026-12-31',
      memo: XSS_SCRIPT_PAYLOAD,
      status: TaskStatus.PENDING,
    });
    await createTaskFixture({
      assigneeId: fixtures.userC.id,
      title: XSS_SCRIPT_PAYLOAD,
      dueDate: '2026-12-31',
      memo: XSS_IMG_PAYLOAD,
      status: TaskStatus.PENDING,
    });

    let dialogTriggered = false;
    page.on('dialog', async (dialog) => {
      dialogTriggered = true;
      await dialog.dismiss();
    });

    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    const table = page.getByRole('table');

    // 목록에서 텍스트 그대로 렌더링 확인
    const imgTaskButton = table.getByRole('button', { name: XSS_IMG_PAYLOAD, exact: true });
    const scriptTaskButton = table.getByRole('button', { name: XSS_SCRIPT_PAYLOAD, exact: true });
    await expect(imgTaskButton).toBeVisible();
    await expect(scriptTaskButton).toBeVisible();

    // 첫 번째 업무 펼침 상세 확인
    await imgTaskButton.click();
    await expect(imgTaskButton).toHaveAttribute('aria-expanded', 'true');
    const imgDetailRegion = table.getByRole('region', { name: `${XSS_IMG_PAYLOAD} 상세 정보`, exact: true });
    await expect(imgDetailRegion).toBeVisible();
    await expect(imgDetailRegion.getByRole('heading', { name: XSS_IMG_PAYLOAD })).toBeVisible();
    await expect(imgDetailRegion).toContainText(XSS_SCRIPT_PAYLOAD);
    await imgTaskButton.click();
    await expect(imgTaskButton).toHaveAttribute('aria-expanded', 'false');

    // 두 번째 업무 펼침 상세 확인
    await scriptTaskButton.click();
    await expect(scriptTaskButton).toHaveAttribute('aria-expanded', 'true');
    const scriptDetailRegion = table.getByRole('region', {
      name: `${XSS_SCRIPT_PAYLOAD} 상세 정보`,
      exact: true,
    });
    await expect(scriptDetailRegion).toBeVisible();
    await expect(scriptDetailRegion.getByRole('heading', { name: XSS_SCRIPT_PAYLOAD })).toBeVisible();
    await expect(scriptDetailRegion).toContainText(XSS_IMG_PAYLOAD);
    await scriptTaskButton.click();
    await expect(scriptTaskButton).toHaveAttribute('aria-expanded', 'false');

    // 수정 폼 입력값도 안전하게 문자열로 표시되는지 확인
    await table.getByRole('button', { name: `${XSS_IMG_PAYLOAD} 수정` }).click();
    const editDialog = page.getByRole('dialog', { name: '업무 수정' });
    await expect(editDialog.getByLabel('업무명 *')).toHaveValue(XSS_IMG_PAYLOAD);
    await expect(editDialog.getByLabel('메모')).toHaveValue(XSS_SCRIPT_PAYLOAD);
    await editDialog.getByRole('button', { name: '취소' }).click();

    // 스크립트 미실행 검증
    const xssExecuted = await page.evaluate(() => {
      const targetWindow = window as unknown as { __xss?: unknown };
      return targetWindow.__xss;
    });
    expect(xssExecuted).toBeUndefined();
    expect(dialogTriggered).toBe(false);
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
  });
});
