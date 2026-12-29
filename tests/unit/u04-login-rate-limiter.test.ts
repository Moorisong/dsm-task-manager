import { describe, expect, it } from 'vitest';

import { LOGIN_BLOCK_MS, LOGIN_MAX_FAILURES } from '@/server/auth/auth.constants';
import { type AttemptReservation, createLoginRateLimiter } from '@/server/auth/login-rate-limiter';

const BASE_TIME_MS = Date.parse('2027-05-10T00:00:00.000Z');
const ONE_SECOND_MS = 1000;

function createVirtualClock(initialMs: number): { now: () => number; advance: (ms: number) => void } {
  let current = initialMs;
  return {
    now: (): number => current,
    advance: (ms: number): void => {
      current += ms;
    },
  };
}

describe('U04: 로그인 시도 제한 (가상 시각)', () => {
  // 시나리오: U04-threshold-and-isolation
  // 검증 내용: 계정·IP 각각 4회 실패까지 허용, 5회 실패 시 제한. 다른 IP여도 계정 제한, 다른 계정이어도 IP 제한
  // 예상 결과: 4회 false, 5회 true, 교차 IP/계정 제한 적용, 무관 조합은 허용
  it('U04: 4회 실패까지 허용하고 5회 실패 시 계정·IP 단위로 독립 제한한다', () => {
    const clock = createVirtualClock(BASE_TIME_MS);
    const limiter = createLoginRateLimiter({ now: clock.now });

    for (let attempt = 1; attempt < LOGIN_MAX_FAILURES; attempt += 1) {
      limiter.recordFailure('user-a', '10.0.0.1');
      expect(limiter.isBlocked('user-a', '10.0.0.1')).toBe(false);
    }

    limiter.recordFailure('user-a', '10.0.0.1');
    expect(limiter.isBlocked('user-a', '10.0.0.1')).toBe(true);
    // 다른 IP여도 동일 계정은 제한
    expect(limiter.isBlocked('user-a', '10.0.0.99')).toBe(true);
    // 다른 계정이어도 동일 IP는 제한
    expect(limiter.isBlocked('user-b', '10.0.0.1')).toBe(true);
    // 무관한 계정·IP 조합은 허용
    expect(limiter.isBlocked('user-b', '10.0.0.99')).toBe(false);
  });

  // 시나리오: U04-block-expiry
  // 검증 내용: 차단 시작 후 14분 59초는 제한 유지, 15분 경과 시 해제
  // 예상 결과: LOGIN_BLOCK_MS - 1000에서 true, LOGIN_BLOCK_MS 도달 시 false
  it('U04: 제한 시작 후 14분 59초에는 유지되고 15분 경과 시 해제된다', () => {
    const clock = createVirtualClock(BASE_TIME_MS);
    const limiter = createLoginRateLimiter({ now: clock.now });

    for (let attempt = 0; attempt < LOGIN_MAX_FAILURES; attempt += 1) {
      limiter.recordFailure('user-a', '10.0.0.1');
    }
    expect(limiter.isBlocked('user-a', '10.0.0.1')).toBe(true);

    clock.advance(LOGIN_BLOCK_MS - ONE_SECOND_MS);
    expect(limiter.isBlocked('user-a', '10.0.0.1')).toBe(true);

    clock.advance(ONE_SECOND_MS);
    expect(limiter.isBlocked('user-a', '10.0.0.1')).toBe(false);
  });

  // 시나리오: U04-success-resets-account-only
  // 검증 내용: 로그인 성공 시 계정 실패 기록만 초기화하고 IP 실패 기록은 유지
  // 예상 결과: 계정 카운터 리셋으로 타 IP에서 4회 추가 실패 허용, 기존 IP는 1회 추가 실패로 즉시 제한
  it('U04: 로그인 성공 시 계정 기록만 초기화하고 IP 기록은 유지한다', () => {
    const clock = createVirtualClock(BASE_TIME_MS);
    const limiter = createLoginRateLimiter({ now: clock.now });

    for (let attempt = 0; attempt < LOGIN_MAX_FAILURES - 1; attempt += 1) {
      limiter.recordFailure('user-a', '10.0.0.1');
    }
    expect(limiter.isBlocked('user-a', '10.0.0.1')).toBe(false);

    limiter.recordSuccess('user-a');

    // 계정 실패 기록은 초기화되어 다른 IP에서 다시 4회까지 실패 허용
    for (let attempt = 0; attempt < LOGIN_MAX_FAILURES - 1; attempt += 1) {
      limiter.recordFailure('user-a', '10.0.0.2');
      expect(limiter.isBlocked('user-a', '10.0.0.2')).toBe(false);
    }

    // 기존 IP(10.0.0.1) 기록은 유지되므로 다른 계정의 1회 실패만으로 5회 제한 도달
    limiter.recordFailure('user-b', '10.0.0.1');
    expect(limiter.isBlocked('user-b', '10.0.0.1')).toBe(true);
    expect(limiter.isBlocked('user-c', '10.0.0.1')).toBe(true);
  });

  // 시나리오: U04-sweep-expired
  // 검증 내용: 만료된 윈도우 및 차단 항목이 sweepExpired 실행 시 정리되는지 검증
  // 예상 결과: 만료 전 항목 수 유지, 만료 경과 후 sweepExpired 호출 시 항목 수 0
  it('U04: 만료된 실패·차단 항목을 sweepExpired로 정리한다', () => {
    const clock = createVirtualClock(BASE_TIME_MS);
    const limiter = createLoginRateLimiter({ now: clock.now });

    // 계정·IP 2개 항목 생성(차단 미만 윈도우)
    limiter.recordFailure('temp-user', '10.0.0.10');
    expect(limiter.getEntryCount()).toBe(2);

    // 차단 상태의 계정·IP 2개 항목 생성
    clock.advance(ONE_SECOND_MS);
    for (let attempt = 0; attempt < LOGIN_MAX_FAILURES; attempt += 1) {
      limiter.recordFailure('blocked-user', '10.0.0.20');
    }
    expect(limiter.getEntryCount()).toBe(4);

    // temp-user 윈도우만 만료된 시점(blocked-user 해제 1ms 전)
    clock.advance(LOGIN_BLOCK_MS - 1);
    limiter.sweepExpired();
    expect(limiter.getEntryCount()).toBe(2);

    // blocked-user 차단까지 만료된 시점
    clock.advance(1);
    limiter.sweepExpired();
    expect(limiter.getEntryCount()).toBe(0);
  });

  // 시나리오: U04-reserve-attempt-concurrency
  // 검증 내용: 동시 인증 시도 예약(inFlight)으로 최대 실패 횟수 초과 우회를 차단하고 해제·정착 중복 호출을 방지
  // 예상 결과: 5개 슬롯 예약 시 6번째는 null 반환, release 후 재예약 가능, fail/succeed는 1회만 반영
  it('U04: 동시 인증 슬롯 예약으로 제한 우회를 막고 정착 메서드는 1회만 적용된다', () => {
    const clock = createVirtualClock(BASE_TIME_MS);
    const limiter = createLoginRateLimiter({ now: clock.now });

    const reservations: AttemptReservation[] = [];
    for (let index = 0; index < LOGIN_MAX_FAILURES; index += 1) {
      const slot = limiter.reserveAttempt('user-c', '10.0.0.30');
      expect(slot).not.toBeNull();
      if (slot !== null) {
        reservations.push(slot);
      }
    }

    // 5개 inFlight가 점유 중이면 추가 시도 예약 거부
    expect(limiter.reserveAttempt('user-c', '10.0.0.30')).toBeNull();
    expect(limiter.isBlocked('user-c', '10.0.0.30')).toBe(true);

    // release는 중복 호출해도 안전하며 슬롯 반환 후 새 시도 허용
    const firstSlot = reservations.shift();
    expect(firstSlot).toBeDefined();
    firstSlot?.release();
    firstSlot?.release();
    expect(limiter.isBlocked('user-c', '10.0.0.30')).toBe(false);

    // 4개 fail 중복 호출 시에도 4회만 누적됨
    for (const slot of reservations) {
      slot.fail();
      slot.fail();
    }
    expect(limiter.isBlocked('user-c', '10.0.0.30')).toBe(false);

    // 남은 1회 실패 예약 후 실패 처리 시 5회 도달로 차단
    const lastSlot = limiter.reserveAttempt('user-c', '10.0.0.30');
    expect(lastSlot).not.toBeNull();
    lastSlot?.fail();
    expect(limiter.isBlocked('user-c', '10.0.0.30')).toBe(true);
  });
});
