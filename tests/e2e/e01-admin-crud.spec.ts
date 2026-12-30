/**
 * 시나리오 ID: E01 (관리자 핵심 흐름)
 * 검증 내용: 관리자 로그인 → 업무 등록(모달) → 카드 기본 노출 상세 확인(클릭·펼침 없음)
 *           → 수정·재배정(미리보기 안내·변경 전/후 토스트·카드 즉시 반영)
 *           → 새 세션 영속성 → 삭제 확인 팝업(취소 시 유지, 확인 시 제거 및 새 세션 영속성).
 * 예상 결과: 모든 등록·수정·재배정·삭제 결과가 토스트/카드 목록에 즉시 반영되고 새 세션에서도 영속적으로 유지된다.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { kstDateFromToday } from '../support/date';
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

function getTaskCard(page: Page, title: string): Locator {
  return page.locator('article').filter({
    has: page.getByRole('heading', { name: title, exact: true }),
  });
}

test.describe('E01 관리자 핵심 흐름', () => {
  let fixtures: E2eFixtures;

  test.beforeEach(async () => {
    fixtures = await resetAndSeedE2eFixtures();
  });

  test.afterAll(async () => {
    await disconnectE2eDatabase();
  });

  test('등록 → 카드 기본 노출 확인 → 수정·재배정 → 삭제(취소/확인) 및 새 세션 영속성', async ({ page, browser }) => {
    const initialTitle = 'E01 신규 업무';
    const initialDueDate = kstDateFromToday(7);
    const initialMemo = '초기 등록 메모입니다.';
    const updatedTitle = 'E01 수정·재배정 업무';
    const updatedDueDate = kstDateFromToday(14);
    const updatedMemo = '수정된 업무 메모입니다.';

    // 1. 관리자 로그인
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    await expect(page.getByRole('link', { name: '대시보드' })).toBeVisible();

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
    const createdCard = getTaskCard(page, initialTitle);
    await expect(createdCard).toBeVisible();
    await expect(createdCard).toContainText(E2E_DISPLAY_NAMES.USER_B);
    await expect(createdCard).toContainText(initialDueDate);
    await expect(createdCard).toContainText('미진행');
    await expect(createdCard).toContainText(initialMemo);
    await expect(createdCard.getByRole('button', { name: '진행 시작' })).toBeVisible();
    await expect(createdCard.getByRole('button', { name: `${initialTitle} 수정` })).toBeVisible();
    await expect(createdCard.getByRole('button', { name: `${initialTitle} 삭제` })).toBeVisible();

    // 3. 수정·재배정 → 미리보기 안내·토스트 + 카드 즉시 반영
    await createdCard.getByRole('button', { name: `${initialTitle} 수정` }).click();
    const editDialog = page.getByRole('dialog', { name: '업무 수정' });
    await expect(editDialog).toBeVisible();
    await editDialog.getByRole('button', { name: '취소' }).click();
    await expect(editDialog).toBeHidden();

    await createdCard.getByRole('button', { name: `${initialTitle} 수정` }).click();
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

    const updatedCard = getTaskCard(page, updatedTitle);
    await expect(updatedCard).toBeVisible();
    await expect(updatedCard).toContainText(E2E_DISPLAY_NAMES.USER_C);
    await expect(updatedCard).toContainText(updatedDueDate);
    await expect(updatedCard).toContainText(updatedMemo);

    // 4. 새 브라우저 컨텍스트에서 수정·재배정 영속성 확인
    const persistContext = await browser.newContext();
    try {
      const persistPage = await persistContext.newPage();
      await loginAs(persistPage, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
      const persistedCard = getTaskCard(persistPage, updatedTitle);
      await expect(persistedCard).toBeVisible();
      await expect(persistedCard).toContainText(E2E_DISPLAY_NAMES.USER_C);
      await expect(persistedCard).toContainText(updatedDueDate);
      await expect(persistedCard).toContainText(updatedMemo);
    } finally {
      await persistContext.close();
    }

    // 5. 삭제 취소 시 유지
    await updatedCard.getByRole('button', { name: `${updatedTitle} 삭제` }).click();
    const deleteDialog = page.getByRole('alertdialog', { name: '업무 삭제' });
    await expect(deleteDialog).toBeVisible();
    await expect(deleteDialog).toContainText(`${updatedTitle} 업무를 삭제하시겠습니까?`);
    await deleteDialog.getByRole('button', { name: '취소' }).click();
    await expect(deleteDialog).toBeHidden();
    await expect(updatedCard).toBeVisible();

    // 6. 삭제 확인 → 카드 제거
    await updatedCard.getByRole('button', { name: `${updatedTitle} 삭제` }).click();
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByRole('button', { name: '삭제' }).click();
    await expect(page.getByText('업무가 삭제되었습니다.')).toBeVisible();
    await expect(getTaskCard(page, updatedTitle)).toHaveCount(0);

    // 7. 새 브라우저 컨텍스트에서 삭제 영속성 확인
    const afterDeleteContext = await browser.newContext();
    try {
      const afterDeletePage = await afterDeleteContext.newPage();
      await loginAs(afterDeletePage, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
      await expect(getTaskCard(afterDeletePage, updatedTitle)).toHaveCount(0);
      const tasks = await apiGetTasks(afterDeletePage);
      expect(tasks.some((task) => task.title === updatedTitle)).toBe(false);
    } finally {
      await afterDeleteContext.close();
    }
  });
});
