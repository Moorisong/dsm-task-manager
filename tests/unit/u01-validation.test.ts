import { describe, expect, it } from 'vitest';

import { PASSWORD_MAX_BYTES, loginSchema, utf8ByteLength } from '@/shared/auth/login.schema';
import { TASK_STATUS } from '@/shared/task/task-status';
import {
  MEMO_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  changeStatusSchema,
  createTaskSchema,
  deleteTaskSchema,
  dueDateSchema,
  memoSchema,
  taskListQuerySchema,
  titleSchema,
  updateTaskSchema,
  uuidSchema,
} from '@/shared/task/task.schemas';
import { getTodayKstDateOnly, isDueDateAllowedForCreate, isDueDateAllowedForUpdate } from '@/shared/time/date-only';

const VALID_UUID_A = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_B = '22222222-2222-4222-8222-222222222222';
const VALID_DUE_DATE = '2027-05-10';

describe('U01: 입력 경계 및 스키마 검증', () => {
  // 시나리오: U01-title-length
  // 검증 내용: 업무명 0자·공백만·101자는 거부하고, 1자·100자는 trim 적용 후 허용
  // 예상 결과: 0자/공백만/101자 실패, 앞뒤 공백이 있는 1자/100자 trim 결과 성공
  it('U01: 업무명(title) 경계 길이와 trim 규칙을 검증한다', () => {
    expect(titleSchema.safeParse('').success).toBe(false);
    expect(titleSchema.safeParse('   \t\n  ').success).toBe(false);
    expect(titleSchema.safeParse('가'.repeat(TITLE_MAX_LENGTH + 1)).success).toBe(false);

    const minResult = titleSchema.safeParse('  가  ');
    expect(minResult.success).toBe(true);
    if (minResult.success) {
      expect(minResult.data).toBe('가');
    }

    const exactMax = 'a'.repeat(TITLE_MAX_LENGTH);
    const maxResult = titleSchema.safeParse(`  ${exactMax}  `);
    expect(maxResult.success).toBe(true);
    if (maxResult.success) {
      expect(maxResult.data).toBe(exactMax);
    }
  });

  // 시나리오: U01-memo-length
  // 검증 내용: 메모 0자·undefined·null은 null로 정규화하고 2000자 허용, 2001자 거부
  // 예상 결과: 빈 값은 null 반환, 2000자 성공, 2001자 실패
  it('U01: 메모(memo) 경계 길이와 빈 값 null 정규화를 검증한다', () => {
    expect(memoSchema.parse('')).toBeNull();
    expect(memoSchema.parse(undefined)).toBeNull();
    expect(memoSchema.parse(null)).toBeNull();

    const maxMemo = '메'.repeat(MEMO_MAX_LENGTH);
    const maxResult = memoSchema.safeParse(maxMemo);
    expect(maxResult.success).toBe(true);
    if (maxResult.success) {
      expect(maxResult.data).toBe(maxMemo);
    }

    expect(memoSchema.safeParse('메'.repeat(MEMO_MAX_LENGTH + 1)).success).toBe(false);
  });

  // 시나리오: U01-uuid
  // 검증 내용: 유효한 UUID만 허용하고 잘못된 UUID 형식은 거부
  // 예상 결과: 정상 UUID 성공, 비정상 문자열/빈 문자열 실패
  it('U01: 잘못된 UUID를 거부하고 유효한 UUID를 허용한다', () => {
    expect(uuidSchema.safeParse(VALID_UUID_A).success).toBe(true);
    expect(uuidSchema.safeParse('').success).toBe(false);
    expect(uuidSchema.safeParse('not-a-uuid').success).toBe(false);
    expect(uuidSchema.safeParse('11111111-1111-1111-1111-11111111111').success).toBe(false);
  });

  // 시나리오: U01-due-date
  // 검증 내용: 날짜 형식·윤년 검증 + KST 오늘 자정 경계 및 등록·수정 과거 날짜 정책 검증
  // 예상 결과: 잘못된 날짜·등록 과거·수정 과거 변경 실패, 윤년·오늘·미래·만료 기존 날짜 유지 성공
  it('U01: 날짜(dueDate) 형식·윤년 및 KST 기준 등록·수정 마감일 정책을 검증한다', () => {
    expect(dueDateSchema.safeParse('2027-02-29').success).toBe(false);
    expect(dueDateSchema.safeParse('2027-13-01').success).toBe(false);
    expect(dueDateSchema.safeParse('2027-1-1').success).toBe(false);
    expect(dueDateSchema.safeParse('2027-00-10').success).toBe(false);
    expect(dueDateSchema.safeParse('2027-04-31').success).toBe(false);
    expect(dueDateSchema.safeParse('2027/05/01').success).toBe(false);
    expect(dueDateSchema.safeParse('2028-02-29').success).toBe(true);

    expect(getTodayKstDateOnly(new Date('2026-12-28T14:59:59.000Z'))).toBe('2026-12-28');
    expect(getTodayKstDateOnly(new Date('2026-12-28T15:00:00.000Z'))).toBe('2026-12-29');

    const todayKst = '2026-12-29';
    expect(isDueDateAllowedForCreate('2026-12-28', todayKst)).toBe(false);
    expect(isDueDateAllowedForCreate('2026-12-29', todayKst)).toBe(true);
    expect(isDueDateAllowedForCreate('2026-12-30', todayKst)).toBe(true);
    expect(isDueDateAllowedForCreate('2028-02-29', todayKst)).toBe(true);

    expect(isDueDateAllowedForUpdate('2026-12-28', '2026-12-31', todayKst)).toBe(false);
    expect(isDueDateAllowedForUpdate('2026-12-20', '2026-12-25', todayKst)).toBe(false);
    expect(isDueDateAllowedForUpdate('2026-12-25', '2026-12-25', todayKst)).toBe(true);
    expect(isDueDateAllowedForUpdate('2026-12-29', '2026-12-25', todayKst)).toBe(true);
    expect(isDueDateAllowedForUpdate('2027-01-10', '2026-12-25', todayKst)).toBe(true);
  });

  // 시나리오: U01-strict-unknown-fields
  // 검증 내용: 주요 요청·쿼리 스키마가 알 수 없는 추가 필드를 거부(.strict)
  // 예상 결과: 각 스키마에 미정의 필드 포함 시 모두 safeParse 실패
  it('U01: 모든 입력 스키마가 알 수 없는 추가 필드를 거부한다', () => {
    expect(
      createTaskSchema.safeParse({
        title: '배너 시안',
        assigneeId: VALID_UUID_A,
        dueDate: VALID_DUE_DATE,
        memo: '설명',
        requestId: VALID_UUID_B,
        role: 'ADMIN',
      }).success,
    ).toBe(false);

    expect(
      updateTaskSchema.safeParse({
        title: '배너 시안 수정',
        assigneeId: VALID_UUID_A,
        dueDate: VALID_DUE_DATE,
        memo: null,
        version: 1,
        startedAt: '2027-05-01T00:00:00.000Z',
      }).success,
    ).toBe(false);

    expect(deleteTaskSchema.safeParse({ version: 0, force: true }).success).toBe(false);
    expect(changeStatusSchema.safeParse({ status: TASK_STATUS.IN_PROGRESS, version: 0, extra: 1 }).success).toBe(false);
    expect(taskListQuerySchema.safeParse({ assigneeId: VALID_UUID_A, unknown: 'x' }).success).toBe(false);
    expect(loginSchema.safeParse({ username: 'admin', password: 'secret', role: 'ADMIN' }).success).toBe(false);
  });

  // 시나리오: U01-login-password-bytes
  // 검증 내용: 로그인 비밀번호 앞뒤 공백 보존 및 UTF-8 72바이트 허용/73바이트(ASCII·다국어·이모지) 거부
  // 예상 결과: 공백 포함 비밀번호 원문 유지, 72바이트 성공, 73바이트 이상 실패
  it('U01: 로그인 비밀번호 공백 보존과 UTF-8 72/73바이트 경계를 검증한다', () => {
    const spacedPassword = '  pw with space  ';
    const spacedResult = loginSchema.safeParse({ username: 'user1', password: spacedPassword });
    expect(spacedResult.success).toBe(true);
    if (spacedResult.success) {
      expect(spacedResult.data.password).toBe(spacedPassword);
    }

    expect(loginSchema.safeParse({ username: 'user1', password: '' }).success).toBe(false);

    const ascii72 = 'a'.repeat(PASSWORD_MAX_BYTES);
    const ascii73 = 'a'.repeat(PASSWORD_MAX_BYTES + 1);
    expect(utf8ByteLength(ascii72)).toBe(72);
    expect(utf8ByteLength(ascii73)).toBe(73);
    expect(loginSchema.safeParse({ username: 'user1', password: ascii72 }).success).toBe(true);
    expect(loginSchema.safeParse({ username: 'user1', password: ascii73 }).success).toBe(false);

    // 한글 1자는 UTF-8 3바이트: 24자 = 72바이트, 24자 + 'a' = 73바이트
    const korean72 = '가'.repeat(24);
    const korean73 = `${korean72}a`;
    expect(utf8ByteLength(korean72)).toBe(72);
    expect(utf8ByteLength(korean73)).toBe(73);
    expect(loginSchema.safeParse({ username: 'user1', password: korean72 }).success).toBe(true);
    expect(loginSchema.safeParse({ username: 'user1', password: korean73 }).success).toBe(false);

    // 이모지 1자는 UTF-8 4바이트: 18자 = 72바이트, 18자 + 'a' = 73바이트
    const emoji72 = '😀'.repeat(18);
    const emoji73 = `${emoji72}a`;
    expect(utf8ByteLength(emoji72)).toBe(72);
    expect(utf8ByteLength(emoji73)).toBe(73);
    expect(loginSchema.safeParse({ username: 'user1', password: emoji72 }).success).toBe(true);
    expect(loginSchema.safeParse({ username: 'user1', password: emoji73 }).success).toBe(false);
  });

  // 시나리오: U01-status-version-bounds
  // 검증 내용: 상태 변경 스키마는 PENDING 전이를 거부하고 version은 0 이상 정수만 허용
  // 예상 결과: PENDING 상태 및 음수·소수 version 거부, 유효 입력 허용
  it('U01: 상태 변경 요청과 version 경계를 검증한다', () => {
    expect(changeStatusSchema.safeParse({ status: TASK_STATUS.IN_PROGRESS, version: 0 }).success).toBe(true);
    expect(changeStatusSchema.safeParse({ status: TASK_STATUS.COMPLETED, version: 1 }).success).toBe(true);
    expect(changeStatusSchema.safeParse({ status: TASK_STATUS.PENDING, version: 0 }).success).toBe(false);
    expect(changeStatusSchema.safeParse({ status: TASK_STATUS.IN_PROGRESS, version: -1 }).success).toBe(false);
    expect(changeStatusSchema.safeParse({ status: TASK_STATUS.IN_PROGRESS, version: 1.5 }).success).toBe(false);
  });
});
