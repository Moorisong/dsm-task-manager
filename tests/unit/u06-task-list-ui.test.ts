/**
 * 시나리오 ID: U06 (업무 목록 정렬·마감일 강조·URL 필터)
 * 검증 내용: 정렬 기준·동률·완료 업무 분리, KST 날짜 경계 및 상태 필터 파싱
 * 예상 결과: 원본 배열은 보존되고 마감 초과/오늘/D-3/완료 규칙과 필터 링크가 정확하다.
 */
import { describe, expect, it } from 'vitest';

import { getDueDateMeta } from '@/app/(protected)/tasks/task-card-meta';
import { buildTasksHref, parseTaskStatusFilter } from '@/app/(protected)/tasks/task-route.constants';
import { sortTasks } from '@/app/(protected)/tasks/task-sort';
import type { TaskDetail } from '@/shared/task/task.types';

function task(id: string, dueDate: string, createdAt: string, status: TaskDetail['status'] = 'PENDING'): TaskDetail {
  return {
    id,
    dueDate,
    createdAt,
    status,
    title: id,
    assigneeId: 'user',
    assigneeName: '담당자',
    version: 0,
    memo: null,
    startedAt: null,
    completedAt: null,
    elapsedSeconds: null,
  };
}

describe('U06 업무 목록 UI 정책', () => {
  it('마감일 임박순은 미완료 우선, 날짜 동률은 등록일 최신순·ID 순이며 원본을 보존한다', () => {
    const tasks = [
      task('d', '2027-01-03', '2026-12-29T01:00:00Z'),
      task('b', '2027-01-01', '2026-12-29T01:00:00Z'),
      task('a', '2027-01-01', '2026-12-29T01:00:00Z'),
      task('c', '2027-01-01', '2026-12-30T01:00:00Z', 'IN_PROGRESS'),
      task('e', '2026-12-31', '2026-12-30T02:00:00Z', 'COMPLETED'),
    ];
    expect(sortTasks(tasks).map((item) => item.id)).toEqual(['c', 'a', 'b', 'd', 'e']);
    expect(sortTasks(tasks, 'createdAt').map((item) => item.id)).toEqual(['e', 'c', 'a', 'b', 'd']);
    expect(tasks.map((item) => item.id)).toEqual(['d', 'b', 'a', 'c', 'e']);
    expect(sortTasks([])).toEqual([]);
  });

  it('마감 초과·오늘·3일 이내·4일 이후 및 완료 업무를 구분한다', () => {
    const today = '2026-12-30';
    expect(getDueDateMeta('2026-12-29', 'PENDING', today).label).toBe('마감 초과');
    expect(getDueDateMeta(today, 'IN_PROGRESS', today).label).toBe('오늘 마감');
    expect(getDueDateMeta('2026-12-31', 'PENDING', today).label).toBe('D-1');
    expect(getDueDateMeta('2027-01-02', 'PENDING', today).label).toBe('D-3');
    expect(getDueDateMeta('2027-01-03', 'PENDING', today).label).toBeNull();
    expect(getDueDateMeta('2026-12-29', 'COMPLETED', today).label).toBeNull();
    expect(getDueDateMeta('invalid', 'PENDING', today).label).toBeNull();
  });

  it('상태 필터 링크는 담당자와 복합 적용되며 잘못된 상태는 전체로 처리한다', () => {
    expect(buildTasksHref()).toBe('/tasks');
    expect(buildTasksHref('', 'IN_PROGRESS')).toBe('/tasks?status=IN_PROGRESS');
    expect(buildTasksHref('user&1', 'COMPLETED')).toBe('/tasks?assigneeId=user%261&status=COMPLETED');
    expect(parseTaskStatusFilter('COMPLETED')).toBe('COMPLETED');
    expect(parseTaskStatusFilter('unknown')).toBe('ALL');
    expect(parseTaskStatusFilter(null)).toBe('ALL');
  });
});
