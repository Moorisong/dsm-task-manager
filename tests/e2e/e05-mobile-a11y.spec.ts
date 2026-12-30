/**
 * 시나리오 ID: E05-MOBILE-A11Y (모바일 카드·N+1 차단·콤팩트 메모/시간 기록 정책)
 * 검증 내용: 목록 진입 시 GET /api/tasks/:id 호출 0회(N+1 차단), 목록 상단 KST 안내 1회 노출,
 *           메모·시간 기록 유무에 따른 영역 완전 제거, 한 줄(20px) 고정 말줄임과 넘침 시 펼치기·접기,
 *           PC 행 단위 높이 통일 및 모바일 개별 높이 조절, 화면 크기와 수정 후 버튼 노출 재판단,
 *           아이콘 버튼 접근성 이름·툴팁·터치 영역, 모바일(390×844) 및 PC(1280×800) 가로 스크롤 없음.
 * 예상 결과: 빈 영역 여백 없이 콤팩트하게 표시되고 PC는 같은 행끼리만 높이가 일치하며 모바일은 자동 조절된다.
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
    await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: '두 줄 메모 업무',
      dueDate: sampleDueDate,
      memo: '첫째 줄\n둘째 줄',
      status: TaskStatus.PENDING,
    });
    await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title: '시간만 있는 업무',
      dueDate: kstDateFromToday(4),
      memo: null,
      status: TaskStatus.IN_PROGRESS,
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
      const twoLineCard = page.locator('article').filter({
        has: page.getByRole('heading', { name: '두 줄 메모 업무', exact: true }),
      });
      const longCard = page.locator('article').filter({
        has: page.getByRole('heading', { name: '긴 메모 업무', exact: true }),
      });
      const emptyCard = page.locator('article').filter({
        has: page.getByRole('heading', { name: '빈 메모 업무', exact: true }),
      });
      const timeOnlyCard = page.locator('article').filter({
        has: page.getByRole('heading', { name: '시간만 있는 업무', exact: true }),
      });
      const completedCard = page.locator('article').filter({
        has: page.getByRole('heading', { name: fixtures.tasks.completedForB.title, exact: true }),
      });

      await expect(shortCard).toBeVisible();
      await expect(twoLineCard).toBeVisible();
      await expect(longCard).toBeVisible();
      await expect(emptyCard).toBeVisible();
      await expect(timeOnlyCard).toBeVisible();
      await expect(completedCard).toBeVisible();

      // N+1 차단 및 목록 상단 KST 안내 1회 노출 검증
      expect(detailRequests).toHaveLength(0);
      await expect(page.getByText('모든 시간은 한국시간(KST) 기준으로 표시됩니다.')).toHaveCount(1);
      await expect(page.getByText('시간 기록 (KST)')).toHaveCount(0);

      // 메모·시간 기록 유무에 따른 영역 완전 제거 검증
      await expect(emptyCard.getByTestId('task-memo-box')).toHaveCount(0);
      await expect(emptyCard.getByTestId('task-time-record')).toHaveCount(0);
      await expect(timeOnlyCard.getByTestId('task-memo-box')).toHaveCount(0);
      await expect(timeOnlyCard.getByTestId('task-time-record')).toBeVisible();
      await expect(shortCard.getByTestId('task-memo-box')).toBeVisible();
      await expect(shortCard.getByTestId('task-time-record')).toHaveCount(0);
      await expect(shortCard).toContainText(fixtures.tasks.pendingForB.memo ?? '');
      await expect(shortCard.getByRole('button', { name: '펼치기' })).toHaveCount(0);
      await expect(twoLineCard.getByRole('button', { name: '펼치기' })).toBeVisible();
      await expect(emptyCard.getByRole('button', { name: '펼치기' })).toHaveCount(0);

      // 접힘 상태 메모는 항상 한 줄(20px)로 표시되며 2줄 이상/긴 메모는 펼치기 제공
      expect(await shortCard.getByTestId('task-memo-box').evaluate((el) => el.clientHeight)).toBe(20);
      expect(await twoLineCard.getByTestId('task-memo-box').evaluate((el) => el.clientHeight)).toBe(20);
      expect(await longCard.getByTestId('task-memo-box').evaluate((el) => el.clientHeight)).toBe(20);

      // PC 행 단위 높이 통일 및 행 간 독립 높이 검증
      const rowStats = await page.locator('article').evaluateAll((elements) => {
        const rows = new Map<number, number[]>();
        for (const el of elements) {
          const top = Math.round(el.getBoundingClientRect().top);
          const list = rows.get(top) ?? [];
          list.push(el.clientHeight);
          rows.set(top, list);
        }
        return Array.from(rows.values());
      });
      for (const heights of rowStats) {
        if (heights.length === 2) {
          expect(heights[0]).toBe(heights[1]);
        }
      }
      const flatHeights = rowStats.flat();
      expect(Math.min(...flatHeights)).toBeLessThan(Math.max(...flatHeights));

      const toggle = longCard.getByRole('button', { name: '펼치기' });
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      const collapsedHeight = await longCard.evaluate((el) => el.clientHeight);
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

      const longMemoScrollablePc = await longCard.getByTestId('task-memo-box').evaluate((el) => {
        return el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth + 1;
      });
      expect(longMemoScrollablePc).toBe(true);
      await longCard.getByRole('button', { name: '접기' }).click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(await longCard.getByTestId('task-memo-box').evaluate((el) => el.clientHeight)).toBe(20);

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

      // 모바일(390×844) 뷰포트: 카드별 높이 자동 조절 및 터치 영역 검증
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(longCard).toBeVisible();
      const emptyMobileHeight = await emptyCard.evaluate((el) => el.clientHeight);
      const shortMobileHeight = await shortCard.evaluate((el) => el.clientHeight);
      const completedMobileHeight = await completedCard.evaluate((el) => el.clientHeight);
      expect(emptyMobileHeight).toBeLessThan(shortMobileHeight);
      expect(emptyMobileHeight).toBeLessThan(completedMobileHeight);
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

  // E05: 한 줄 경계, 반응형 줄바꿈 및 메모 수정에 따라 필요한 경우에만 버튼을 표시한다.
  test('실제 메모 줄바꿈에 따른 버튼 표시, 화면 크기 및 메모 수정 후 재판단', async ({ page }) => {
    const title = '메모 표시 경계 업무';
    const oneLineMemo = '짧은 한 줄 메모';
    const twoLineMemo = '첫째 줄\n둘째 줄';
    const responsiveMemo = 'W'.repeat(30);
    await createTaskFixture({
      assigneeId: fixtures.userB.id,
      title,
      dueDate: kstDateFromToday(3),
      memo: oneLineMemo,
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

    await expect(memo).toHaveText(oneLineMemo);
    await expect(expand).toHaveCount(0);
    await editMemo(twoLineMemo);
    await expect(memo).toHaveText(twoLineMemo);
    await expect(expand).toBeVisible();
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
    await editMemo(oneLineMemo);
    await expect(memo).toHaveText(oneLineMemo);
    await expect(collapse).toHaveCount(0);
    await expect(expand).toHaveCount(0);

    await editMemo('');
    await expect(memo).toHaveCount(0);
    await expect(expand).toHaveCount(0);
  });
});
