/**
 * 시나리오 ID: E01 (관리자 핵심 흐름)
 * 검증 내용: 관리자 로그인 → 업무 등록 → 상세 확인 → 수정·재배정(변경 미리보기 안내·변경 전/후 토스트)
 *           → 삭제 확인 팝업(취소 시 유지, 확인 시 제거) → 목록 갱신 및 새 브라우저 컨텍스트 영속성 검증.
 * 예상 결과: 모든 등록·수정·재배정·삭제 결과가 토스트/목록에 반영되고, 새 세션에서도 영속적으로 유지된다.
 */
import { expect, test } from '@playwright/test';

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

test.describe('E01 관리자 핵심 흐름', () => {
  let fixtures: E2eFixtures;

  test.beforeEach(async () => {
    fixtures = await resetAndSeedE2eFixtures();
  });

  test.afterAll(async () => {
    await disconnectE2eDatabase();
  });

  test('등록 → 상세 확인 → 수정·재배정 → 삭제(취소/확인) 및 새 세션 영속성', async ({ page, browser }) => {
    const initialTitle = 'E01 신규 업무';
    const initialDueDate = '2026-12-31';
    const initialMemo = '초기 등록 메모입니다.';
    const updatedTitle = 'E01 수정·재배정 업무';
    const updatedDueDate = '2027-01-15';
    const updatedMemo = '수정된 업무 메모입니다.';

    // 1. 관리자 로그인
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    await expect(page.getByRole('link', { name: '대시보드' })).toBeVisible();

    // 2. 업무 등록
    await page.getByRole('button', { name: '+ 업무 등록' }).click();
    const createDialog = page.getByRole('dialog', { name: '업무 등록' });
    await expect(createDialog).toBeVisible();
    await createDialog.getByLabel('업무명 *').fill(initialTitle);
    await createDialog.getByLabel('담당자 *').selectOption(fixtures.userB.id);
    await createDialog.getByLabel('마감일 *').fill(initialDueDate);
    await createDialog.getByLabel('메모').fill(initialMemo);
    await createDialog.getByRole('button', { name: '등록' }).click();

    await expect(page.getByText('업무가 등록되었습니다.')).toBeVisible();
    const createdRow = page.getByRole('row').filter({ hasText: initialTitle });
    await expect(createdRow).toBeVisible();
    await expect(createdRow).toContainText(E2E_DISPLAY_NAMES.USER_B);
    await expect(createdRow).toContainText(initialDueDate);
    await expect(createdRow).toContainText('미진행');

    // 3. 상세 확인
    await createdRow.getByRole('button', { name: initialTitle, exact: true }).click();
    const detailDialog = page.getByRole('dialog', { name: '업무 상세' });
    await expect(detailDialog).toBeVisible();
    await expect(detailDialog.getByRole('heading', { name: initialTitle })).toBeVisible();
    await expect(detailDialog).toContainText(E2E_DISPLAY_NAMES.USER_B);
    await expect(detailDialog).toContainText(initialDueDate);
    await expect(detailDialog).toContainText(initialMemo);
    await expect(detailDialog).toContainText('미진행');
    await detailDialog.getByRole('button', { name: '닫기', exact: true }).first().click();
    await expect(detailDialog).toBeHidden();

    // 4. 수정·재배정 (변경 미리보기 안내·변경 전/후 토스트)
    await page.getByRole('button', { name: `${initialTitle} 수정` }).click();
    const editDialog = page.getByRole('dialog', { name: '업무 수정' });
    await expect(editDialog).toBeVisible();
    await editDialog.getByLabel('업무명 *').fill(updatedTitle);
    await editDialog.getByLabel('담당자 *').selectOption(fixtures.userC.id);
    await editDialog.getByLabel('마감일 *').fill(updatedDueDate);
    await editDialog.getByLabel('메모').fill(updatedMemo);

    await expect(
      editDialog.getByText(`담당자가 변경됩니다: ${E2E_DISPLAY_NAMES.USER_B} → ${E2E_DISPLAY_NAMES.USER_C}`),
    ).toBeVisible();
    await editDialog.getByRole('button', { name: '저장' }).click();

    await expect(
      page.getByText(`담당자가 ${E2E_DISPLAY_NAMES.USER_B}에서 ${E2E_DISPLAY_NAMES.USER_C}(으)로 변경되었습니다.`),
    ).toBeVisible();
    const updatedRow = page.getByRole('row').filter({ hasText: updatedTitle });
    await expect(updatedRow).toBeVisible();
    await expect(updatedRow).toContainText(E2E_DISPLAY_NAMES.USER_C);
    await expect(updatedRow).toContainText(updatedDueDate);

    // 5. 새 브라우저 컨텍스트에서 수정·재배정 영속성 확인
    const persistContext = await browser.newContext();
    try {
      const persistPage = await persistContext.newPage();
      await loginAs(persistPage, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
      const persistedRow = persistPage.getByRole('row').filter({ hasText: updatedTitle });
      await expect(persistedRow).toBeVisible();
      await expect(persistedRow).toContainText(E2E_DISPLAY_NAMES.USER_C);
      await persistedRow.getByRole('button', { name: updatedTitle, exact: true }).click();
      const persistedDetail = persistPage.getByRole('dialog', { name: '업무 상세' });
      await expect(persistedDetail).toContainText(updatedMemo);
      await persistedDetail.getByRole('button', { name: '닫기', exact: true }).first().click();
    } finally {
      await persistContext.close();
    }

    // 6. 삭제 확인 팝업: 취소 시 유지
    await page.getByRole('button', { name: `${updatedTitle} 삭제` }).click();
    const deleteDialog = page.getByRole('alertdialog', { name: '업무 삭제' });
    await expect(deleteDialog).toBeVisible();
    await expect(deleteDialog).toContainText(`${updatedTitle} 업무를 삭제하시겠습니까?`);
    await deleteDialog.getByRole('button', { name: '취소' }).click();
    await expect(deleteDialog).toBeHidden();
    await expect(page.getByRole('row').filter({ hasText: updatedTitle })).toBeVisible();

    // 7. 삭제 확인 팝업: 삭제 확인 시 제거
    await page.getByRole('button', { name: `${updatedTitle} 삭제` }).click();
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByRole('button', { name: '삭제' }).click();
    await expect(page.getByText('업무가 삭제되었습니다.')).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: updatedTitle })).toHaveCount(0);

    // 8. 새 브라우저 컨텍스트에서 삭제 영속성 확인
    const afterDeleteContext = await browser.newContext();
    try {
      const afterDeletePage = await afterDeleteContext.newPage();
      await loginAs(afterDeletePage, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
      await expect(afterDeletePage.getByRole('row').filter({ hasText: updatedTitle })).toHaveCount(0);
      const tasks = await apiGetTasks(afterDeletePage);
      expect(tasks.some((task) => task.title === updatedTitle)).toBe(false);
    } finally {
      await afterDeleteContext.close();
    }
  });
});
