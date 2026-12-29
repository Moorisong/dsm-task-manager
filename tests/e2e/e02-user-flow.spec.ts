/**
 * 시나리오 ID: E02 (일반 사용자 핵심 흐름)
 * 검증 내용: 일반 사용자 로그인 → 전체/담당자 필터 URL 반영 → 본인 업무 상세에서 진행중·완료 전환
 *           → 시작/완료 시각·경과 시간 표시 확인 → 완료 후·타인 업무 변경 버튼 미표시
 *           → 헤더 대시보드 메뉴 미표시 및 /dashboard 직접 접근 시 /tasks 리다이렉트.
 * 예상 결과: 본인 업무만 상태 변경 가능하며 관리자 기능·메뉴·경로가 모두 차단된다.
 */
import { expect, test } from '@playwright/test';

import {
  disconnectE2eDatabase,
  E2E_PASSWORD,
  E2E_USERNAMES,
  loginAs,
  resetAndSeedE2eFixtures,
  type E2eFixtures,
} from './helpers';

const KST_DATETIME_PATTERN = /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/;

test.describe('E02 일반 사용자 핵심 흐름', () => {
  let fixtures: E2eFixtures;

  test.beforeEach(async () => {
    fixtures = await resetAndSeedE2eFixtures();
  });

  test.afterAll(async () => {
    await disconnectE2eDatabase();
  });

  test('필터 URL 반영, 본인 업무 진행중/완료 및 시간 표시, 권한 제한 확인', async ({ page }) => {
    // 1. 일반 사용자 B 로그인
    await loginAs(page, E2E_USERNAMES.USER_B, E2E_PASSWORD);

    // 2. 헤더에 대시보드 메뉴 미표시 및 관리(수정/삭제) 버튼 미표시
    await expect(page.getByRole('link', { name: '대시보드' })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: '관리' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '+ 업무 등록' })).toHaveCount(0);

    // 3. /dashboard 직접 접근 시 /tasks 리다이렉트
    await page.goto('/dashboard');
    await page.waitForURL(/\/tasks(?:\?.*)?$/);
    await expect(page.getByRole('heading', { name: '업무 목록' })).toBeVisible();

    // 4. 전체/담당자 필터 URL 반영 확인
    const filterSelect = page.getByLabel('담당자');
    await expect(page.getByRole('button', { name: 'B 미진행', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'C 미진행', exact: true })).toBeVisible();

    await filterSelect.selectOption(fixtures.userB.id);
    await page.waitForURL(new RegExp(`/tasks\\?assigneeId=${fixtures.userB.id}`));
    await expect(page.getByRole('button', { name: 'B 미진행', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'C 미진행', exact: true })).toHaveCount(0);

    await filterSelect.selectOption(fixtures.userC.id);
    await page.waitForURL(new RegExp(`/tasks\\?assigneeId=${fixtures.userC.id}`));
    await expect(page.getByRole('button', { name: 'C 미진행', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'B 미진행', exact: true })).toHaveCount(0);

    // 5. 타인 업무 상세: 상태 변경 버튼 미표시
    await page.getByRole('button', { name: 'C 미진행', exact: true }).click();
    const otherDetail = page.getByRole('dialog', { name: '업무 상세' });
    await expect(otherDetail).toBeVisible();
    await expect(otherDetail.getByRole('heading', { name: 'C 미진행' })).toBeVisible();
    await expect(otherDetail.getByRole('button', { name: '진행 시작' })).toHaveCount(0);
    await expect(otherDetail.getByRole('button', { name: '완료' })).toHaveCount(0);
    await otherDetail.getByRole('button', { name: '닫기', exact: true }).first().click();

    // 전체 보기로 복귀 시 URL 쿼리 제거
    await filterSelect.selectOption('');
    await page.waitForURL((url) => url.pathname === '/tasks' && !url.searchParams.has('assigneeId'));
    await expect(page.getByRole('button', { name: 'B 미진행', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'C 미진행', exact: true })).toBeVisible();

    // 6. 본인 업무 상세: 진행 시작 → 완료 → 시각/경과 시간 표시 및 버튼 미표시
    await page.getByRole('button', { name: 'B 미진행', exact: true }).click();
    const ownDetail = page.getByRole('dialog', { name: '업무 상세' });
    await expect(ownDetail).toBeVisible();
    await expect(ownDetail.getByText('미진행', { exact: true })).toBeVisible();

    await ownDetail.getByRole('button', { name: '진행 시작' }).click();
    await expect(page.getByText('업무 상태가 진행중으로 변경되었습니다.')).toBeVisible();
    await expect(ownDetail.getByText('시간 기록 (KST)')).toBeVisible();
    await expect(ownDetail.locator('dd').filter({ hasText: KST_DATETIME_PATTERN }).first()).toBeVisible();
    await expect(ownDetail.getByRole('button', { name: '완료' })).toBeVisible();

    await ownDetail.getByRole('button', { name: '완료' }).click();
    // 테스트 환경은 DISCORD_WEBHOOK_URL이 비어 있으므로 알림 실패 경고 토스트가 표시되며 완료 상태는 유지됨
    await expect(
      page.getByText(/업무가 완료되었습니다\.|업무는 완료되었으나 Discord 알림 전송에 실패했습니다\./),
    ).toBeVisible();
    await expect(ownDetail.getByText('시작 시각')).toBeVisible();
    await expect(ownDetail.getByText('완료 시각')).toBeVisible();
    await expect(ownDetail.getByText('소요 시간')).toBeVisible();

    const dateTimes = ownDetail.locator('dd').filter({ hasText: KST_DATETIME_PATTERN });
    await expect(dateTimes).toHaveCount(2);
    await expect(ownDetail).toContainText('1분 미만');

    // 완료 후 상태 변경 버튼 미표시
    await expect(ownDetail.getByRole('button', { name: '진행 시작' })).toHaveCount(0);
    await expect(ownDetail.getByRole('button', { name: '완료' })).toHaveCount(0);
    await ownDetail.getByRole('button', { name: '닫기', exact: true }).first().click();

    const updatedRow = page.getByRole('row').filter({ hasText: 'B 미진행' });
    await expect(updatedRow).toContainText('완료');
  });
});
