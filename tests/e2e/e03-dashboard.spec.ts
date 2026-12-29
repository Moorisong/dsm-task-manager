/**
 * 시나리오 ID: E03 (대시보드)
 * 검증 내용: 관리자 대시보드 5개 요약 지표·담당자별 표/CSS 막대(0건 사용자 포함)·
 *           '현재 담당자 기준으로 집계됩니다.' 문구 → 담당자 클릭 시 /tasks?assigneeId= 이동 및 필터 일치
 *           → 재배정/삭제 후 대시보드 재조회 집계 변화 검증.
 * 예상 결과: 집계 수치가 현재 담당자 및 미삭제 업무 기준으로 정확히 반영된다.
 */
import { expect, test } from '@playwright/test';

import {
  disconnectE2eDatabase,
  E2E_DISPLAY_NAMES,
  E2E_PASSWORD,
  E2E_USERNAMES,
  loginAs,
  resetAndSeedE2eFixtures,
  type E2eFixtures,
} from './helpers';

test.describe('E03 대시보드 집계 및 연동', () => {
  let fixtures: E2eFixtures;

  test.beforeEach(async () => {
    fixtures = await resetAndSeedE2eFixtures();
  });

  test.afterAll(async () => {
    await disconnectE2eDatabase();
  });

  test('요약 지표·표/막대(0건 포함)·필터 이동·재배정/삭제 후 재조회 집계 확인', async ({ page }) => {
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);

    // 1. 대시보드 이동 및 기준 문구 확인
    await page.getByRole('link', { name: '대시보드' }).click();
    await page.waitForURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: '대시보드' })).toBeVisible();
    await expect(page.getByText('현재 담당자 기준으로 집계됩니다.')).toBeVisible();

    // 2. 5개 요약 지표 확인 (전체 6, 미진행 2, 진행중 2, 완료 2, 남은 업무 4)
    const summary = page.getByRole('region', { name: '전체 업무 요약' });
    await expect(summary).toContainText('전체');
    await expect(summary).toContainText('미진행');
    await expect(summary).toContainText('진행중');
    await expect(summary).toContainText('완료');
    await expect(summary).toContainText('남은 업무');
    const summaryCards = summary.locator('div.p-4');
    await expect(summaryCards).toHaveCount(5);
    await expect(summaryCards.nth(0)).toContainText('6건');
    await expect(summaryCards.nth(1)).toContainText('2건');
    await expect(summaryCards.nth(2)).toContainText('2건');
    await expect(summaryCards.nth(3)).toContainText('2건');
    await expect(summaryCards.nth(4)).toContainText('4건');

    // 3. 담당자별 CSS 막대그래프 (0건 사용자 D 포함)
    const chartList = page.getByRole('list', { name: '담당자별 남은 업무 막대그래프' });
    const chartItemB = chartList.getByRole('listitem').filter({ hasText: E2E_DISPLAY_NAMES.USER_B });
    const chartItemC = chartList.getByRole('listitem').filter({ hasText: E2E_DISPLAY_NAMES.USER_C });
    const chartItemD = chartList.getByRole('listitem').filter({ hasText: E2E_DISPLAY_NAMES.USER_D });
    await expect(chartItemB).toContainText('2건');
    await expect(chartItemC).toContainText('2건');
    await expect(chartItemD).toContainText('0건');

    // 4. 담당자별 업무 현황 표 (0건 사용자 D 포함)
    const workloadTable = page.getByRole('table');
    const rowB = workloadTable.getByRole('row').filter({ hasText: E2E_DISPLAY_NAMES.USER_B });
    const rowC = workloadTable.getByRole('row').filter({ hasText: E2E_DISPLAY_NAMES.USER_C });
    const rowD = workloadTable.getByRole('row').filter({ hasText: E2E_DISPLAY_NAMES.USER_D });
    await expect(rowB.locator('td')).toHaveText(['3', '1', '1', '1', '2']);
    await expect(rowC.locator('td')).toHaveText(['3', '1', '1', '1', '2']);
    await expect(rowD.locator('td')).toHaveText(['0', '0', '0', '0', '0']);

    // 5. 담당자 클릭 시 /tasks?assigneeId= 이동 및 필터 일치 확인
    await rowB.getByRole('link', { name: E2E_DISPLAY_NAMES.USER_B }).click();
    await page.waitForURL(new RegExp(`/tasks\\?assigneeId=${fixtures.userB.id}`));
    await expect(page.getByLabel('담당자')).toHaveValue(fixtures.userB.id);
    await expect(page.getByRole('heading', { name: 'B 미진행', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'C 미진행', exact: true })).toHaveCount(0);

    // 6. 전체 보기 전환 → B 미진행을 D로 재배정, C 완료 삭제
    await page.getByLabel('담당자').selectOption('');
    await page.waitForURL((url) => url.pathname === '/tasks' && !url.searchParams.has('assigneeId'));

    await page.getByRole('button', { name: 'B 미진행 수정' }).click();
    const editDialog = page.getByRole('dialog', { name: '업무 수정' });
    await editDialog.getByLabel('담당자 *').selectOption(fixtures.userD.id);
    await editDialog.getByRole('button', { name: '저장' }).click();
    await expect(editDialog).toBeHidden();

    await page.getByRole('button', { name: 'C 완료 삭제' }).click();
    const deleteDialog = page.getByRole('alertdialog', { name: '업무 삭제' });
    await deleteDialog.getByRole('button', { name: '삭제' }).click();
    await expect(deleteDialog).toBeHidden();

    // 7. 대시보드 재조회 집계 검증 (전체 5, 미진행 2, 진행중 2, 완료 1, 남은 업무 4)
    await page.getByRole('link', { name: '대시보드' }).click();
    await page.waitForURL(/\/dashboard$/);
    await page.getByRole('button', { name: '새로고침' }).click();

    await expect(summaryCards.nth(0)).toContainText('5건');
    await expect(summaryCards.nth(1)).toContainText('2건');
    await expect(summaryCards.nth(2)).toContainText('2건');
    await expect(summaryCards.nth(3)).toContainText('1건');
    await expect(summaryCards.nth(4)).toContainText('4건');

    await expect(rowB.locator('td')).toHaveText(['2', '0', '1', '1', '1']);
    await expect(rowC.locator('td')).toHaveText(['2', '1', '1', '0', '2']);
    await expect(rowD.locator('td')).toHaveText(['1', '1', '0', '0', '1']);
    await expect(chartItemD).toContainText('1건');
  });
});
