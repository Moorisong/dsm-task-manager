/**
 * 시나리오 ID: E06 (세션 만료·XSS 방어)
 * 검증 내용: 세션 쿠키 삭제/만료 후 상세·목록·대시보드 API 호출 시 401 세션 만료 재로그인 안내 배너 표시,
 *           XSS 형태 업무명·메모가 실행되지 않고 순수 텍스트로만 표시되는지 검증.
 * 예상 결과: 401 시 재로그인 안내 배너와 로그인 리다이렉트가 동작하며, XSS 스크립트가 전혀 실행되지 않는다.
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

  test('세션 쿠키 삭제 후 상세·목록 API 401 및 세션 만료 재로그인 안내 배너 표시', async ({ page, context }) => {
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    await expect(page.getByRole('button', { name: 'B 미진행', exact: true })).toBeVisible();

    // 세션 쿠키 삭제
    await context.clearCookies();

    // 목록 API 직접 호출 시 401 확인
    const listResponse = await page.request.get('/api/tasks');
    expect(listResponse.status()).toBe(401);

    // 상세 API 호출 시 401 응답 및 상단 세션 만료 배너 표시
    const detailResponsePromise = page.waitForResponse(
      (res) => res.url().includes(`/api/tasks/${fixtures.tasks.pendingForB.id}`) && res.status() === 401,
    );
    await page.getByRole('button', { name: 'B 미진행', exact: true }).click();
    await detailResponsePromise;

    // 모달 내 세션 만료 안내 확인 후 닫기 (Radix Dialog의 배경 aria-hidden 해제)
    const detailDialog = page.getByRole('dialog', { name: '업무 상세' });
    await expect(detailDialog).toContainText(SESSION_EXPIRED_MESSAGE);
    await page.keyboard.press('Escape');
    await expect(detailDialog).toBeHidden();

    const banner = page.getByRole('alert').filter({ has: page.getByRole('link', { name: '다시 로그인' }) });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(SESSION_EXPIRED_MESSAGE);

    // 다시 로그인 링크 이동 시 세션 만료 안내 표시
    await banner.getByRole('link', { name: '다시 로그인' }).click();
    await page.waitForURL(/\/login\?reason=session-expired$/);
    await expect(page.getByRole('alert').filter({ hasText: SESSION_EXPIRED_MESSAGE })).toBeVisible();
  });

  test('XSS 형태 업무명·메모가 실행되지 않고 순수 텍스트로 표시', async ({ page }) => {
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

    // 목록에서 텍스트 그대로 렌더링 확인
    const imgTaskButton = page.getByRole('button', { name: XSS_IMG_PAYLOAD, exact: true });
    const scriptTaskButton = page.getByRole('button', { name: XSS_SCRIPT_PAYLOAD, exact: true });
    await expect(imgTaskButton).toBeVisible();
    await expect(scriptTaskButton).toBeVisible();

    // 첫 번째 업무 상세 확인
    await imgTaskButton.click();
    const detailDialog = page.getByRole('dialog', { name: '업무 상세' });
    await expect(detailDialog).toBeVisible();
    await expect(detailDialog.getByRole('heading', { name: XSS_IMG_PAYLOAD })).toBeVisible();
    await expect(detailDialog).toContainText(XSS_SCRIPT_PAYLOAD);
    await detailDialog.getByRole('button', { name: '닫기', exact: true }).first().click();

    // 두 번째 업무 상세 확인
    await scriptTaskButton.click();
    await expect(detailDialog).toBeVisible();
    await expect(detailDialog.getByRole('heading', { name: XSS_SCRIPT_PAYLOAD })).toBeVisible();
    await expect(detailDialog).toContainText(XSS_IMG_PAYLOAD);
    await detailDialog.getByRole('button', { name: '닫기', exact: true }).first().click();

    // 수정 폼 입력값도 안전하게 문자열로 표시되는지 확인
    await page.getByRole('button', { name: `${XSS_IMG_PAYLOAD} 수정` }).click();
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
