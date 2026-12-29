import { describe, expect, it } from 'vitest';

import { fromDateOnlyString, isValidDateOnly, toDateOnlyString } from '@/shared/time/date-only';
import { computeElapsedSeconds } from '@/shared/time/elapsed';
import { formatElapsed, formatKstDateTime } from '@/shared/time/format';

describe('U03: 시간 계산·포맷·날짜 문자열 보존', () => {
  // 시나리오: U03-compute-elapsed-null
  // 검증 내용: 미진행(둘 다 null), 진행중(completedAt null), startedAt null, 비정상 문자열 입력 처리
  // 예상 결과: 모두 null 반환
  it('U03: 시작/완료 시각이 없거나 유효하지 않으면 null을 반환한다', () => {
    const sampleIso = '2027-05-10T01:00:00.000Z';
    expect(computeElapsedSeconds(null, null)).toBeNull();
    expect(computeElapsedSeconds(sampleIso, null)).toBeNull();
    expect(computeElapsedSeconds(null, sampleIso)).toBeNull();
    expect(computeElapsedSeconds('invalid-date', sampleIso)).toBeNull();
    expect(computeElapsedSeconds(sampleIso, 'invalid-date')).toBeNull();
  });

  // 시나리오: U03-compute-elapsed-seconds
  // 검증 내용: 동일 시각은 0, 밀리초 차이는 정수 초 내림(floor) 적용, Date/ISO 입력 동등성 검증
  // 예상 결과: 동일 시각 0, 1500ms→1, 59999ms→59, 60000ms→60
  it('U03: 완료 경과 시간을 정수 초 내림으로 계산한다', () => {
    const baseIso = '2027-05-10T01:00:00.000Z';
    expect(computeElapsedSeconds(baseIso, baseIso)).toBe(0);
    expect(computeElapsedSeconds(baseIso, '2027-05-10T01:00:01.500Z')).toBe(1);
    expect(computeElapsedSeconds(baseIso, '2027-05-10T01:00:59.999Z')).toBe(59);
    expect(computeElapsedSeconds(baseIso, '2027-05-10T01:01:00.000Z')).toBe(60);

    const startDate = new Date(baseIso);
    const endDate = new Date('2027-05-10T02:03:04.900Z');
    expect(computeElapsedSeconds(startDate, endDate)).toBe(3784);
  });

  // 시나리오: U03-format-elapsed
  // 검증 내용: 0초·59초는 '1분 미만', 60초는 '1분', 일·시간·분 조합 시 0인 단위는 생략
  // 예상 결과: 경계값 및 조합 문자열이 정확히 일치
  it('U03: 경과 시간을 1분 미만 및 일·시간·분(0 단위 생략)으로 포맷한다', () => {
    expect(formatElapsed(0)).toBe('1분 미만');
    expect(formatElapsed(59)).toBe('1분 미만');
    expect(formatElapsed(-5)).toBe('1분 미만');
    expect(formatElapsed(Number.NaN)).toBe('1분 미만');
    expect(formatElapsed(Number.POSITIVE_INFINITY)).toBe('1분 미만');

    expect(formatElapsed(60)).toBe('1분');
    expect(formatElapsed(119)).toBe('1분');
    expect(formatElapsed(3600)).toBe('1시간');
    expect(formatElapsed(3660)).toBe('1시간 1분');
    expect(formatElapsed(86400)).toBe('1일');
    expect(formatElapsed(86460)).toBe('1일 1분');
    expect(formatElapsed(90000)).toBe('1일 1시간');
    expect(formatElapsed(93780)).toBe('1일 2시간 3분');
    expect(formatElapsed(93785)).toBe('1일 2시간 3분');
  });

  // 시나리오: U03-format-kst-datetime
  // 검증 내용: UTC→KST(+9시간) 변환 시 자정·연도 경계를 00:00 표기로 정확히 처리하고 잘못된 입력 시 예외 발생
  // 예상 결과: 15:00Z는 익일 00:00, 14:59Z는 당일 23:59, 잘못된 시각은 RangeError
  it('U03: UTC 자정 및 연도 경계 시각을 KST 형식으로 정확히 변환한다', () => {
    expect(formatKstDateTime('2026-12-31T14:59:00.000Z')).toBe('2026-12-31 23:59');
    expect(formatKstDateTime('2026-12-31T15:00:00.000Z')).toBe('2027-01-01 00:00');
    expect(formatKstDateTime(new Date('2027-03-01T00:05:00.000Z'))).toBe('2027-03-01 09:05');
    expect(() => formatKstDateTime('not-a-date')).toThrow(RangeError);
  });

  // 시나리오: U03-date-only-roundtrip
  // 검증 내용: date-only 문자열이 타임존 오차 없이 Date 왕복 변환 후 동일 문자열로 보존되는지 검증
  // 예상 결과: 일반·윤년·연말 날짜 왕복 일치, UTC 자정 유지, 잘못된 입력 RangeError
  it('U03: 마감일 YYYY-MM-DD 문자열이 왕복 변환 후에도 그대로 보존된다', () => {
    const samples = ['2026-12-31', '2027-01-01', '2028-02-29', '2020-05-15'];
    for (const value of samples) {
      expect(isValidDateOnly(value)).toBe(true);
      const parsed = fromDateOnlyString(value);
      expect(parsed.getUTCHours()).toBe(0);
      expect(parsed.getUTCMinutes()).toBe(0);
      expect(parsed.getUTCSeconds()).toBe(0);
      expect(toDateOnlyString(parsed)).toBe(value);
    }

    expect(isValidDateOnly('2027-02-29')).toBe(false);
    expect(() => fromDateOnlyString('2027-02-29')).toThrow(RangeError);
    expect(() => toDateOnlyString(new Date('invalid'))).toThrow(RangeError);
  });
});
