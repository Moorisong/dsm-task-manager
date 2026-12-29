import { describe, expect, it } from 'vitest';

import { type TaskStatusGroupRow, aggregateWorkload } from '@/server/dashboard/workload-aggregator';
import { getAllowedOrigins } from '@/server/http/origin';
import { type CompletionNotificationPayload, buildCompletionMessage } from '@/server/notifications/completion-message';
import { TASK_STATUS } from '@/shared/task/task-status';
import type { UserSummary } from '@/shared/user/user.types';

describe('U05: 서버 순수 헬퍼 경계 검증 (대시보드 집계·알림 메시지)', () => {
  // 시나리오: U05-workload-empty-users (관련 명세: I11 순수 로직 경계)
  // 검증 내용: 빈 사용자 목록 및 업무가 없는 사용자 입력 시 모든 지표가 0으로 초기화되는지 검증
  // 예상 결과: totals 전 항목 0, 업무 없는 사용자 행도 모든 지표 0 유지
  it('U05: 빈 사용자 목록과 업무 없는 사용자의 집계 지표를 0으로 반환한다', () => {
    const emptyResult = aggregateWorkload([], []);
    expect(emptyResult).toEqual({
      totals: { total: 0, pending: 0, inProgress: 0, completed: 0, remaining: 0 },
      assignees: [],
    });

    const idleUsers: UserSummary[] = [{ id: 'user-d', displayName: '사용자D' }];
    const idleResult = aggregateWorkload(idleUsers, []);
    expect(idleResult).toEqual({
      totals: { total: 0, pending: 0, inProgress: 0, completed: 0, remaining: 0 },
      assignees: [
        {
          assigneeId: 'user-d',
          assigneeName: '사용자D',
          total: 0,
          pending: 0,
          inProgress: 0,
          completed: 0,
          remaining: 0,
        },
      ],
    });
  });

  // 시나리오: U05-workload-mixed-statuses (관련 명세: I11 순수 로직 경계)
  // 검증 내용: 혼합 상태에서 remaining=pending+inProgress, total=remaining+completed 계산 및 미등록 담당자 행 무시
  // 예상 결과: 담당자별 지표와 팀 totals 합계 정확 일치, 알 수 없는 assigneeId 행 제외
  it('U05: 혼합 상태 업무량 집계 시 remaining=pending+inProgress와 총합이 정확히 일치한다', () => {
    const users: UserSummary[] = [
      { id: 'user-b', displayName: '사용자B' },
      { id: 'user-c', displayName: '사용자C' },
      { id: 'user-d', displayName: '사용자D' },
    ];
    const rows: TaskStatusGroupRow[] = [
      { assigneeId: 'user-b', status: TASK_STATUS.PENDING, _count: { _all: 2 } },
      { assigneeId: 'user-b', status: TASK_STATUS.IN_PROGRESS, _count: { _all: 3 } },
      { assigneeId: 'user-b', status: TASK_STATUS.COMPLETED, _count: { _all: 4 } },
      { assigneeId: 'user-c', status: TASK_STATUS.PENDING, _count: { _all: 1 } },
      { assigneeId: 'user-c', status: TASK_STATUS.COMPLETED, _count: { _all: 5 } },
      { assigneeId: 'unknown-user', status: TASK_STATUS.PENDING, _count: { _all: 99 } },
    ];

    const result = aggregateWorkload(users, rows);
    expect(result.assignees).toEqual([
      {
        assigneeId: 'user-b',
        assigneeName: '사용자B',
        pending: 2,
        inProgress: 3,
        completed: 4,
        remaining: 5,
        total: 9,
      },
      {
        assigneeId: 'user-c',
        assigneeName: '사용자C',
        pending: 1,
        inProgress: 0,
        completed: 5,
        remaining: 1,
        total: 6,
      },
      {
        assigneeId: 'user-d',
        assigneeName: '사용자D',
        pending: 0,
        inProgress: 0,
        completed: 0,
        remaining: 0,
        total: 0,
      },
    ]);
    expect(result.totals).toEqual({
      pending: 3,
      inProgress: 3,
      completed: 9,
      remaining: 6,
      total: 15,
    });
  });

  // 시나리오: U05-completion-message-safety (관련 명세: I10 순수 로직 경계)
  // 검증 내용: allowed_mentions.parse=[] 차단, KST 완료 시각·경과 시간 포함, 메모 미포함 확인
  // 예상 결과: allowed_mentions가 { parse: [] }, 필수 정보 포함, 메모 문자열 절대 미노출
  it('U05: 완료 알림 메시지는 멘션 자동 해석을 차단하고 메모 내용을 포함하지 않는다', () => {
    const secretMemo = 'SECRET_INTERNAL_MEMO_DO_NOT_LEAK';
    const payloadWithMemo: CompletionNotificationPayload & { memo: string } = {
      taskId: 'task-1',
      title: '메인 배너 제작',
      assigneeName: '@everyone 디자이너B',
      completedAt: '2026-12-31T15:00:00.000Z',
      elapsedSeconds: 3660,
      memo: secretMemo,
    };

    const message = buildCompletionMessage(payloadWithMemo);

    expect(message.allowed_mentions).toEqual({ parse: [] });
    expect(message.username).toBe('DSM Task Manager');
    expect(message.embeds).toHaveLength(1);
    const embed = message.embeds[0]!;
    expect(embed.title).toBe('✅ 업무 완료 알림');
    expect(embed.color).toBe(0x23a559);
    expect(embed.description).toContain('메인 배너 제작');
    expect(embed.description).toContain('@everyone 디자이너B');
    expect(embed.description).toContain('2027-01-01 00:00');
    expect(embed.description).toContain('1시간 1분');
    expect(embed.description).not.toContain(secretMemo);
  });

  // 시나리오: U05-completion-message-under-minute (관련 명세: I10 순수 로직 경계)
  // 검증 내용: 경과 시간이 60초 미만일 때 '1분 미만' 표기 적용
  // 예상 결과: embed description에 '1분 미만' 포함
  it('U05: 완료 알림 경과 시간이 1분 미만이면 1분 미만으로 표시한다', () => {
    const message = buildCompletionMessage({
      taskId: 'task-2',
      title: '아이콘 점검',
      assigneeName: '사용자C',
      completedAt: '2027-05-10T01:00:00.000Z',
      elapsedSeconds: 42,
    });

    expect(message.allowed_mentions).toEqual({ parse: [] });
    expect(message.embeds[0]?.description).toContain('1분 미만');
  });

  // 시나리오: U05-origin-env-policy (관련 명세: I13 신뢰 경계)
  // 검증 내용: 개발 환경 로컬 루프백 별칭 허용 및 운영·테스트 환경 단일 Origin 엄격 제한
  // 예상 결과: development+http 루프백만 localhost/127.0.0.1 동일 포트 허용, 타 포트·외부·production·test는 차단
  it('U05: Origin 허용 목록은 개발 환경 로컬 루프백 별칭만 허용하고 운영·테스트는 엄격히 제한한다', () => {
    const devAllowed = getAllowedOrigins('http://127.0.0.1:3100', 'development');
    expect(devAllowed.has('http://127.0.0.1:3100')).toBe(true);
    expect(devAllowed.has('http://localhost:3100')).toBe(true);
    expect(devAllowed.has('http://localhost:3000')).toBe(false);
    expect(devAllowed.has('https://evil.example.com')).toBe(false);

    const prodAllowed = getAllowedOrigins('https://dsm.example.com', 'production');
    expect(prodAllowed.has('https://dsm.example.com')).toBe(true);
    expect(prodAllowed.has('http://localhost:3100')).toBe(false);
    expect(prodAllowed.has('http://127.0.0.1:3100')).toBe(false);

    const testAllowed = getAllowedOrigins('http://127.0.0.1:3101', 'test');
    expect(testAllowed.has('http://127.0.0.1:3101')).toBe(true);
    expect(testAllowed.has('http://localhost:3101')).toBe(false);
  });
});
