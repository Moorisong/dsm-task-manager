/**
 * 시나리오 ID: E05-MOBILE-A11Y (모바일 카드·N+1 차단·메모 스크롤 정책)
 * 검증 내용: 목록 진입 시 GET /api/tasks/:id 호출 0회(N+1 차단),
 *           짧은·긴·빈 메모의 동일 높이와 카드 확장 격리, 두 줄 경계, 화면 크기와 수정 후 버튼 노출 재판단,
 *           아이콘 버튼 접근성 이름·툴팁·터치 영역, 펼치기·접기 및 스크롤,
 *           모바일(390×844) 및 PC(1280×800) 뷰포트에서 가로 스크롤 없음.
 * 예상 결과: 반응형 카드 레이아웃이 깨지지 않고, N+1 요청이 없으며, 빈 메모 안내 없이 기본 높이가 같다.
 *           넘치는 메모만 펼치기·접기가 가능하며 기존 버튼 접근성 이름 및 정렬 동작이 보존된다.
 */
import { expect, test, type Request } from '@playwright/test';
import { TaskStatus } from '@prisma/client';

import { kstDateFromToday } from '../support/date';
import { createTaskFixture } from '../support/db';
import {
  disconnectE2eDatabase,
  E2E_PASSWORD,
  E2E_USERNAMES,
  loginAs,
  resetAndSeedE2eFixtures,
  type E2eFixtures,
} from './helpers';

const LONG_MEMO = Array.from({ length: 12 }, (_, index) => `${index + 1}번째 줄 상세 메모 내용입니다.`).join('\n');

test.describe('E05 카드 레이아웃·N+1 차단·메모 정책', () => {
  let fixtures: E2eFixtures;

  test.beforeEach(async () => {
    fixtures = await resetAndSeedE2eFixtures();
  });

  test.afterAll(async () => {
    await disconnectE2eDatabase();
  });

  test('목록 진입 시 GET /api/tasks/:id 0회(N+1 차단), 짧은/긴/빈 메모 표시, PC·모바일 가로 스크롤 없음', async ({
    page,
  }) => {
    const sampleDueDate = kstDateFromToday(3);
    await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: '긴 메모 업무',
      dueDate: sampleDueDate,
      memo: `${LONG_MEMO}\nhttps://example.com/${'a'.repeat(80)}`,
      status: TaskStatus.PENDING,
    });
    await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: '빈 메모 업무',
      dueDate: sampleDueDate,
      memo: null,
      status: TaskStatus.PENDING,
    });

    const detailRequests: string[] = [];
    const onRequest = (request: Request) => {
      const { pathname } = new URL(request.url());
      if (request.method() === 'GET' && /^\/api\/tasks\/[^/]+$/.test(pathname)) {
        detailRequests.push(pathname);
      }
    };
    page.on('request', onRequest);

    try {
      await page.setViewportSize({ width: 1280, height: 800 });
      await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);

      const shortCard = page.locator('article').filter({
        has: page.getByRole('heading', { name: fixtures.tasks.pendingForB.title, exact: true }),
      });
      const longCard = page.locator('article').filter({
        has: page.getByRole('heading', { name: '긴 메모 업무', exact: true }),
      });
      const emptyCard = page.locator('article').filter({
        has: page.getByRole('heading', { name: '빈 메모 업무', exact: true }),
      });

      await expect(shortCard).toBeVisible();
      await expect(longCard).toBeVisible();
      await expect(emptyCard).toBeVisible();

      // N+1 차단 검증
      expect(detailRequests).toHaveLength(0);

      // 빈 메모는 안내 없이 두 줄 공간을 유지하고, 긴 메모는 해당 카드에서만 확장된다.
      await expect(shortCard.getByTestId('task-memo-box')).toBeVisible();
      await expect(shortCard).toContainText(fixtures.tasks.pendingForB.memo ?? '');
      await expect(shortCard.getByRole('button', { name: '펼치기' })).toHaveCount(0);
      await expect(emptyCard.getByTestId('task-memo-box')).toBeEmpty();

      const toggle = longCard.getByRole('button', { name: '펼치기' });
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(emptyCard.getByRole('button', { name: '펼치기' })).toHaveCount(0);
      const expectUniformCollapsedHeights = async () => {
        const memoHeights = await Promise.all(
          [shortCard, longCard, emptyCard].map((card) =>
            card.getByTestId('task-memo-box').evaluate((el) => el.clientHeight),
          ),
        );
        expect(memoHeights).toEqual([40, 40, 40]);
        const cardHeights = await Promise.all(
          [shortCard, longCard, emptyCard].map((card) => card.evaluate((el) => el.clientHeight)),
        );
        expect(cardHeights[1]).toBe(cardHeights[0]);
        expect(cardHeights[2]).toBe(cardHeights[0]);
        return longCard.evaluate((el) => el.clientHeight);
      };
      const collapsedHeight = await expectUniformCollapsedHeights();
      const siblingHeight = await shortCard.evaluate((el) => el.clientHeight);
      const edit = longCard.getByRole('button', { name: '긴 메모 업무 수정' });
      const remove = longCard.getByRole('button', { name: '긴 메모 업무 삭제' });
      await expect(edit).toHaveAttribute('title', '수정');
      await expect(remove).toHaveAttribute('title', '삭제');
      await expect(edit).toHaveText('');
      await expect(remove).toHaveText('');
      await expect(longCard.getByRole('button', { name: '진행 시작' })).toBeVisible();
      await toggle.click();
      await expect(longCard.getByRole('button', { name: '접기' })).toHaveAttribute('aria-expanded', 'true');
      await expect(shortCard.getByRole('button', { name: '펼치기' })).toHaveCount(0);
      expect(await longCard.evaluate((el) => el.clientHeight)).toBeGreaterThan(collapsedHeight);
      expect(await shortCard.evaluate((el) => el.clientHeight)).toBe(siblingHeight);

      const longMemoScrollablePc = await longCard.getByTestId('task-memo-box').evaluate((el) => {
        return el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth + 1;
      });
      expect(longMemoScrollablePc).toBe(true);
      await longCard.getByRole('button', { name: '접기' }).click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expectUniformCollapsedHeights();

      // 기본 마감일 정렬과 등록일 최신순 전환을 확인한다.
      await expect(page.getByLabel('정렬')).toHaveValue('dueDate');
      await expect(page.locator('article').first()).toContainText(fixtures.tasks.pendingForB.title);
      await page.getByLabel('정렬').selectOption('createdAt');
      await expect(page.getByLabel('정렬')).toHaveValue('createdAt');
      await page.getByLabel('정렬').selectOption('dueDate');

      const pcNoOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(pcNoOverflow).toBe(true);

      // 모바일(390×844) 뷰포트 검증
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(longCard).toBeVisible();
      await expectUniformCollapsedHeights();
      for (const action of [edit, remove]) {
        const bounds = await action.boundingBox();
        expect(bounds?.width).toBeGreaterThanOrEqual(44);
        expect(bounds?.height).toBeGreaterThanOrEqual(44);
      }
      await toggle.click();
      await expect(longCard.getByRole('button', { name: '접기' })).toHaveAttribute('aria-expanded', 'true');

      const mobileNoOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(mobileNoOverflow).toBe(true);
      expect(detailRequests).toHaveLength(0);
    } finally {
      page.off('request', onRequest);
    }
  });

  // E05: 두 줄 경계, 반응형 줄바꿈 및 메모 수정에 따라 필요한 경우에만 버튼을 표시한다.
  test('실제 메모 줄바꿈에 따른 버튼 표시, 화면 크기 및 메모 수정 후 재판단', async ({ page }) => {
    const title = '메모 표시 경계 업무';
    const twoLineMemo = '첫째 줄\n둘째 줄';
    const responsiveMemo = 'W'.repeat(64);
    await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title,
      dueDate: kstDateFromToday(3),
      memo: twoLineMemo,
      status: TaskStatus.PENDING,
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await loginAs(page, E2E_USERNAMES.ADMIN_A, E2E_PASSWORD);
    const card = page.getByRole('article', { name: title, exact: true });
    const memo = card.getByTestId('task-memo-box');
    const expand = card.getByRole('button', { name: '펼치기', exact: true });
    const collapse = card.getByRole('button', { name: '접기', exact: true });

    const editMemo = async (value: string) => {
      await card.getByRole('button', { name: title + ' 수정' }).click();
      const dialog = page.getByRole('dialog', { name: '업무 수정' });
      await dialog.getByLabel('메모').fill(value);
      await dialog.getByRole('button', { name: '저장' }).click();
      await expect(dialog).toBeHidden();
    };

    await expect(memo).toHaveText(twoLineMemo);
    await expect(expand).toHaveCount(0);
    await editMemo(responsiveMemo);
    await expect(memo).toHaveText(responsiveMemo);
    await expect(expand).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(expand).toBeVisible();
    await expand.click();
    await expect(collapse).toHaveAttribute('aria-expanded', 'true');
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(collapse).toHaveCount(0);
    await expect(expand).toHaveCount(0);

    await editMemo(LONG_MEMO);
    await expect(memo).toHaveText(LONG_MEMO);
    await expect(expand).toBeVisible();
    await expand.click();
    await expect(collapse).toBeVisible();
    await editMemo(twoLineMemo);
    await expect(memo).toHaveText(twoLineMemo);
    await expect(collapse).toHaveCount(0);
    await expect(expand).toHaveCount(0);

    await editMemo('');
    await expect(memo).toBeEmpty();
    expect(await memo.evaluate((el) => el.clientHeight)).toBe(40);
    await expect(expand).toHaveCount(0);
  });
});
