/**
 * 시나리오 ID: E01 (관리자 핵심 흐름)
 * 검증 내용: 관리자 로그인 → 업무 등록(모달) → 아코디언 펼침/접힘 상세 확인(업무명·행 클릭)
 *           → 수정·삭제 버튼 클릭 시 펼침 이벤트 전파 차단 → 수정·재배정(미리보기 안내·변경 전/후 토스트·상세 반영)
 *           → 새 세션 영속성 → 삭제 확인 팝업(취소 시 유지, 확인 시 제거 및 펼침 상세 자동 정리).
 * 예상 결과: 모든 등록·수정·재배정·삭제 결과가 토스트/목록/펼침 상세에 반영되고 새 세션에서도 영속적으로 유지된다.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import {
  apiGetTasks,
  disconnectE2eDatabase,
  E2E_DISPLAY_NAMES,
  E2E_PASSWORD,
  E2E_USERNAMES,
  loginAs,
  resetAndSeedE2eFixtures,
  type E2eFixtures,
} from './helpers';

function getSummaryRow(page: Page, table: Locator, title: string): Locator {
  return table.getByRole('row').filter({
    has: page.getByRole('button', { name: title, exact: true }),
  });
}

function getDetailRegion(table: Locator, title: string): Locator {
  return table.getByRole('region', { name: `${title} 상세 정보`, exact: true });
}

test.describe('E01 관리자 핵심 흐름', () => {
  let fixtures: E2eFixtures;

  test.beforeEach(async () => {
    fixtures = await resetAndSeedE2eFixtures();
  });

  test.afterAll(async () => {
    await disconnectE2eDatabase();
  });

  test('등록 → 펼침/접힘 상세 → 전파 차단 → 수정·재배정 → 삭제(취소/확인) 및 새 세션 영속성', async ({
    page,
    browser,
  }) => {
    const initialTitle = 'E01 신규 업무';
    const initialDueDate = '2026-12-31';
    const initialMemo = '초기 등록 메모입니다.';
    const updatedTitle = 'E01 수정·재배정 업무';
    const updatedDueDate = '2027-01-15';
    const updatedMemo = '수정된 업무 메모입니다.';

    // 1. 관리자 로그인
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    await expect(page.getByRole('link', { name: '대시보드' })).toBeVisible();
    const table = page.getByRole('table');

    // 2. 업무 등록 (모달 유지)
    await page.getByRole('button', { name: '+ 업무 등록' }).click();
    const createDialog = page.getByRole('dialog', { name: '업무 등록' });
    await expect(createDialog).toBeVisible();
    await createDialog.getByLabel('업무명 *').fill(initialTitle);
    await createDialog.getByLabel('담당자 *').selectOption(fixtures.userB.id);
    await createDialog.getByLabel('마감일 *').fill(initialDueDate);
    await createDialog.getByLabel('메모').fill(initialMemo);
    await createDialog.getByRole('button', { name: '등록' }).click();

    await expect(page.getByText('업무가 등록되었습니다.')).toBeVisible();
    const createdRow = getSummaryRow(page, table, initialTitle);
    const createdToggle = createdRow.getByRole('button', { name: initialTitle, exact: true });
    await expect(createdRow).toBeVisible();
    await expect(createdRow).toContainText(E2E_DISPLAY_NAMES.USER_B);
    await expect(createdRow).toContainText(initialDueDate);
    await expect(createdRow).toContainText('미진행');
    await expect(createdToggle).toHaveAttribute('aria-expanded', 'false');

    // 3. 업무명 클릭 펼침 → 상세 확인 → 재클릭 접힘 → 행(셀) 클릭 펼침
    await createdToggle.click();
    await expect(createdToggle).toHaveAttribute('aria-expanded', 'true');
    const createdDetail = getDetailRegion(table, initialTitle);
    await expect(createdDetail).toBeVisible();
    await expect(createdDetail.getByRole('heading', { name: initialTitle })).toBeVisible();
    await expect(createdDetail).toContainText(E2E_DISPLAY_NAMES.USER_B);
    await expect(createdDetail).toContainText(initialDueDate);
    await expect(createdDetail).toContainText(initialMemo);
    await expect(createdDetail).toContainText('미진행');

    await createdToggle.click();
    await expect(createdToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(table.getByRole('region')).toHaveCount(0);

    await createdRow.getByRole('cell', { name: E2E_DISPLAY_NAMES.USER_B }).click();
    await expect(createdToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(createdDetail).toBeVisible();
    await createdToggle.click();
    await expect(createdToggle).toHaveAttribute('aria-expanded', 'false');

    // 4. 수정 버튼 클릭 시 펼침 이벤트 전파 차단 확인 (접힘 상태 유지)
    await table.getByRole('button', { name: `${initialTitle} 수정` }).click();
    const editDialog = page.getByRole('dialog', { name: '업무 수정' });
    await expect(editDialog).toBeVisible();
    await editDialog.getByRole('button', { name: '취소' }).click();
    await expect(editDialog).toBeHidden();
    await expect(createdToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(table.getByRole('region')).toHaveCount(0);

    // 5. 펼쳐진 상태에서 수정·재배정 → 전파 차단 + 미리보기 안내·토스트 + 펼침 상세 즉시 반영
    await createdToggle.click();
    await expect(createdToggle).toHaveAttribute('aria-expanded', 'true');
    await table.getByRole('button', { name: `${initialTitle} 수정` }).click();
    await expect(editDialog).toBeVisible();
    await editDialog.getByLabel('업무명 *').fill(updatedTitle);
    await editDialog.getByLabel('담당자 *').selectOption(fixtures.userC.id);
    await editDialog.getByLabel('마감일 *').fill(updatedDueDate);
    await editDialog.getByLabel('메모').fill(updatedMemo);

    const reassignPreview = `담당자가 변경됩니다: ${E2E_DISPLAY_NAMES.USER_B} → ${E2E_DISPLAY_NAMES.USER_C}`;
    await expect(editDialog.getByText(reassignPreview)).toBeVisible();
    await editDialog.getByRole('button', { name: '저장' }).click();

    const reassignToast = `담당자가 ${E2E_DISPLAY_NAMES.USER_B}에서 ${E2E_DISPLAY_NAMES.USER_C}(으)로 변경되었습니다.`;
    await expect(page.getByText(reassignToast)).toBeVisible();

    const updatedRow = getSummaryRow(page, table, updatedTitle);
    const updatedToggle = updatedRow.getByRole('button', { name: updatedTitle, exact: true });
    await expect(updatedRow).toBeVisible();
    await expect(updatedRow).toContainText(E2E_DISPLAY_NAMES.USER_C);
    await expect(updatedRow).toContainText(updatedDueDate);
    await expect(updatedToggle).toHaveAttribute('aria-expanded', 'true');

    const updatedDetail = getDetailRegion(table, updatedTitle);
    await expect(updatedDetail).toBeVisible();
    await expect(updatedDetail.getByRole('heading', { name: updatedTitle })).toBeVisible();
    await expect(updatedDetail).toContainText(E2E_DISPLAY_NAMES.USER_C);
    await expect(updatedDetail).toContainText(updatedDueDate);
    await expect(updatedDetail).toContainText(updatedMemo);

    // 6. 새 브라우저 컨텍스트에서 수정·재배정 영속성 확인
    const persistContext = await browser.newContext();
    try {
      const persistPage = await persistContext.newPage();
      await loginAs(persistPage, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
      const persistTable = persistPage.getByRole('table');
      const persistedRow = getSummaryRow(persistPage, persistTable, updatedTitle);
      const persistedToggle = persistedRow.getByRole('button', { name: updatedTitle, exact: true });
      await expect(persistedRow).toBeVisible();
      await expect(persistedRow).toContainText(E2E_DISPLAY_NAMES.USER_C);
      await persistedToggle.click();
      await expect(persistedToggle).toHaveAttribute('aria-expanded', 'true');
      const persistedDetail = getDetailRegion(persistTable, updatedTitle);
      await expect(persistedDetail).toContainText(updatedMemo);
      await persistedToggle.click();
      await expect(persistedToggle).toHaveAttribute('aria-expanded', 'false');
    } finally {
      await persistContext.close();
    }

    // 7. 삭제 버튼 이벤트 전파 차단 + 삭제 취소 시 유지 (접힘/펼침 양쪽 확인)
    await updatedToggle.click();
    await expect(updatedToggle).toHaveAttribute('aria-expanded', 'false');
    await table.getByRole('button', { name: `${updatedTitle} 삭제` }).click();
    const deleteDialog = page.getByRole('alertdialog', { name: '업무 삭제' });
    await expect(deleteDialog).toBeVisible();
    await expect(deleteDialog).toContainText(`${updatedTitle} 업무를 삭제하시겠습니까?`);
    await deleteDialog.getByRole('button', { name: '취소' }).click();
    await expect(deleteDialog).toBeHidden();
    await expect(updatedToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(table.getByRole('region')).toHaveCount(0);
    await expect(updatedRow).toBeVisible();

    // 8. 펼침 상태에서 삭제 확인 → 전파 차단 확인 + 목록 제거 + 펼쳐진 상세 자동 정리
    await updatedToggle.click();
    await expect(updatedToggle).toHaveAttribute('aria-expanded', 'true');
    await table.getByRole('button', { name: `${updatedTitle} 삭제` }).click();
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByRole('button', { name: '취소' }).click();
    await expect(deleteDialog).toBeHidden();
    await expect(updatedToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(updatedDetail).toBeVisible();

    await table.getByRole('button', { name: `${updatedTitle} 삭제` }).click();
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByRole('button', { name: '삭제' }).click();
    await expect(page.getByText('업무가 삭제되었습니다.')).toBeVisible();
    await expect(table.getByRole('row').filter({ hasText: updatedTitle })).toHaveCount(0);
    await expect(table.getByRole('region')).toHaveCount(0);

    // 9. 새 브라우저 컨텍스트에서 삭제 영속성 확인
    const afterDeleteContext = await browser.newContext();
    try {
      const afterDeletePage = await afterDeleteContext.newPage();
      await loginAs(afterDeletePage, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
      const afterTable = afterDeletePage.getByRole('table');
      await expect(afterTable.getByRole('row').filter({ hasText: updatedTitle })).toHaveCount(0);
      const tasks = await apiGetTasks(afterDeletePage);
      expect(tasks.some((task) => task.title === updatedTitle)).toBe(false);
    } finally {
      await afterDeleteContext.close();
    }
  });
});
