import { describe, expect, it } from 'vitest';

import {
  TASK_STATUS,
  type TaskStatus,
  canTransition,
  getNextStatus,
  getPreviousStatus,
} from '@/shared/task/task-status';

interface TransitionCase {
  from: TaskStatus;
  to: TaskStatus;
  expected: boolean;
  label: string;
}

const TRANSITION_MATRIX: readonly TransitionCase[] = [
  { from: TASK_STATUS.PENDING, to: TASK_STATUS.PENDING, expected: false, label: '미진행 동일 상태' },
  { from: TASK_STATUS.PENDING, to: TASK_STATUS.IN_PROGRESS, expected: true, label: '미진행→진행중 정방향' },
  { from: TASK_STATUS.PENDING, to: TASK_STATUS.COMPLETED, expected: false, label: '미진행→완료 건너뛰기' },
  { from: TASK_STATUS.IN_PROGRESS, to: TASK_STATUS.PENDING, expected: false, label: '진행중→미진행 역행' },
  { from: TASK_STATUS.IN_PROGRESS, to: TASK_STATUS.IN_PROGRESS, expected: false, label: '진행중 동일 상태' },
  { from: TASK_STATUS.IN_PROGRESS, to: TASK_STATUS.COMPLETED, expected: true, label: '진행중→완료 정방향' },
  { from: TASK_STATUS.COMPLETED, to: TASK_STATUS.PENDING, expected: false, label: '완료→미진행 역행' },
  { from: TASK_STATUS.COMPLETED, to: TASK_STATUS.IN_PROGRESS, expected: false, label: '완료→진행중 역행' },
  { from: TASK_STATUS.COMPLETED, to: TASK_STATUS.COMPLETED, expected: false, label: '완료 재전이' },
];

describe('U02: 업무 상태 전이 규칙', () => {
  // 시나리오: U02-can-transition-matrix
  // 검증 내용: 모든 상태 쌍(9개)에 대해 정방향 인접 전이만 허용하고 건너뛰기·역행·동일 상태·완료 재전이를 거부
  // 예상 결과: PENDING→IN_PROGRESS, IN_PROGRESS→COMPLETED만 true, 나머지 7건 false
  it('U02: 모든 상태 쌍(3×3)에 대해 정방향 인접 전이만 허용한다', () => {
    for (const testCase of TRANSITION_MATRIX) {
      expect(canTransition(testCase.from, testCase.to), testCase.label).toBe(testCase.expected);
    }
  });

  // 시나리오: U02-get-next-status
  // 검증 내용: 각 상태의 다음 허용 상태를 반환하며 완료 상태에서는 null 반환
  // 예상 결과: PENDING→IN_PROGRESS, IN_PROGRESS→COMPLETED, COMPLETED→null
  it('U02: getNextStatus가 정방향 인접 다음 상태 또는 null을 반환한다', () => {
    expect(getNextStatus(TASK_STATUS.PENDING)).toBe(TASK_STATUS.IN_PROGRESS);
    expect(getNextStatus(TASK_STATUS.IN_PROGRESS)).toBe(TASK_STATUS.COMPLETED);
    expect(getNextStatus(TASK_STATUS.COMPLETED)).toBeNull();
  });

  // 시나리오: U02-get-previous-status
  // 검증 내용: 각 상태의 직전 상태를 반환하며 미진행 상태에서는 null 반환
  // 예상 결과: PENDING→null, IN_PROGRESS→PENDING, COMPLETED→IN_PROGRESS
  it('U02: getPreviousStatus가 인접 이전 상태 또는 null을 반환한다', () => {
    expect(getPreviousStatus(TASK_STATUS.PENDING)).toBeNull();
    expect(getPreviousStatus(TASK_STATUS.IN_PROGRESS)).toBe(TASK_STATUS.PENDING);
    expect(getPreviousStatus(TASK_STATUS.COMPLETED)).toBe(TASK_STATUS.IN_PROGRESS);
  });
});
