import '../support/setup-env';

import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { GET as getUsers } from '@/app/api/users/route';
import { LOGIN_MAX_FAILURES, SESSION_MAX_AGE_SECONDS } from '@/server/auth/auth.constants';
import { clock } from '@/server/tasks/clock';
import { ERROR_CODE } from '@/shared/api/error-codes';

import {
  createStandardFixtures,
  createUserFixture,
  disconnectTestDatabase,
  resetDatabase,
  type StandardFixtures,
} from '../support/db';
import {
  buildRequest,
  createAuthCookie,
  hasSessionCookie,
  nextTestIp,
  rawCredentialsPost,
  signOutWithCookie,
} from '../support/http';

const TEST_PASSWORD = 'TestPassword123!';
const ORIGINAL_CLOCK_NOW = clock.now;

function extractErrorSignature(location: string | null): { error: string | null; code: string | null } {
  if (!location) {
    return { error: null, code: null };
  }
  const url = new URL(location, 'http://localhost');
  return {
    error: url.searchParams.get('error'),
    code: url.searchParams.get('code'),
  };
}

describe('I01: 인증 (Auth.js Credentials + 8시간 절대 만료 + 제한 + 비밀번호 바이트 경계)', () => {
  let fixtures: StandardFixtures;

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await createStandardFixtures();
  });

  afterEach(() => {
    clock.now = ORIGINAL_CLOCK_NOW;
  });

  afterAll(async () => {
    clock.now = ORIGINAL_CLOCK_NOW;
    await disconnectTestDatabase();
  });

  // 시나리오: I01-login-success
  // 검증 내용: 올바른 관리자(adminA)·일반(userB) 계정으로 실제 Auth.js 로그인 시 세션 쿠키 발급 및 보호 API 접근 확인
  // 예상 결과: 두 계정 모두 세션 쿠키 포함, GET /api/users 200 응답
  it('I01: 관리자 및 일반 사용자 로그인에 성공하고 보호 API에 접근할 수 있다', async () => {
    const adminCookie = await createAuthCookie(fixtures.adminA.username, TEST_PASSWORD, nextTestIp());
    const userCookie = await createAuthCookie(fixtures.userB.username, TEST_PASSWORD, nextTestIp());

    expect(hasSessionCookie(adminCookie)).toBe(true);
    expect(hasSessionCookie(userCookie)).toBe(true);

    const adminRes = await getUsers(buildRequest('/api/users', { cookie: adminCookie }));
    const userRes = await getUsers(buildRequest('/api/users', { cookie: userCookie }));

    expect(adminRes.status).toBe(200);
    expect(userRes.status).toBe(200);
  });

  // 시나리오: I01-uniform-failure-response
  // 검증 내용: 잘못된 비밀번호와 존재하지 않는 계정 로그인 시 응답 상태 및 오류 파라미터가 동일한지 검증
  // 예상 결과: 두 경우 모두 세션 쿠키 미발급, 동일 status 및 동일 error/code 쿼리 파라미터 반환
  it('I01: 잘못된 비밀번호와 없는 계정 로그인은 동일한 실패 응답을 반환한다', async () => {
    const wrongPasswordResult = await rawCredentialsPost(fixtures.userB.username, 'WrongPassword999!', {
      ip: nextTestIp(),
    });
    const unknownUserResult = await rawCredentialsPost(`nonexistent_${Date.now()}`, 'WrongPassword999!', {
      ip: nextTestIp(),
    });

    expect(hasSessionCookie(wrongPasswordResult.cookie)).toBe(false);
    expect(hasSessionCookie(unknownUserResult.cookie)).toBe(false);
    expect(wrongPasswordResult.response.status).toBe(unknownUserResult.response.status);
    expect(extractErrorSignature(wrongPasswordResult.response.headers.get('Location'))).toEqual(
      extractErrorSignature(unknownUserResult.response.headers.get('Location')),
    );
  });

  // 시나리오: I01-signout-and-invalid-token
  // 검증 내용: 로그아웃(/api/auth/signout) 이후 쿠키 및 변조된 세션 토큰으로 보호 API 접근 차단 검증
  // 예상 결과: 두 경우 모두 GET /api/users 401 UNAUTHENTICATED 응답
  it('I01: 로그아웃 후 쿠키 또는 무효 토큰으로 보호 API 요청 시 401을 반환한다', async () => {
    const sessionCookie = await createAuthCookie(fixtures.userB.username, TEST_PASSWORD, nextTestIp());
    const beforeLogout = await getUsers(buildRequest('/api/users', { cookie: sessionCookie }));
    expect(beforeLogout.status).toBe(200);

    const { cookie: clearedCookie } = await signOutWithCookie(sessionCookie);
    expect(hasSessionCookie(clearedCookie)).toBe(false);

    const afterLogout = await getUsers(buildRequest('/api/users', { cookie: clearedCookie }));
    expect(afterLogout.status).toBe(401);
    const logoutBody: unknown = await afterLogout.json();
    expect(logoutBody).toMatchObject({ code: ERROR_CODE.UNAUTHENTICATED });

    const invalidTokenRes = await getUsers(
      buildRequest('/api/users', { cookie: 'authjs.session-token=invalid.tampered.token' }),
    );
    expect(invalidTokenRes.status).toBe(401);
    const invalidBody: unknown = await invalidTokenRes.json();
    expect(invalidBody).toMatchObject({ code: ERROR_CODE.UNAUTHENTICATED });
  });

  // 시나리오: I01-absolute-8h-expiry
  // 검증 내용: 최초 로그인 시점 기준 중간 세션 조회로 만료가 연장되지 않고 8시간 경과 시 만료되는지 검증
  // 예상 결과: 4시간·7시간59분59초 경과 시 200, 8시간 경과 시 401 UNAUTHENTICATED
  it('I01: 최초 로그인 기준 8시간 경과 시 중간 조회로 연장되지 않고 401을 반환한다', async () => {
    const loginTimeMs = Date.now();
    clock.now = (): Date => new Date(loginTimeMs);

    const cookie = await createAuthCookie(fixtures.userB.username, TEST_PASSWORD, nextTestIp());

    clock.now = (): Date => new Date(loginTimeMs + 4 * 60 * 60 * 1000);
    const atFourHours = await getUsers(buildRequest('/api/users', { cookie }));
    expect(atFourHours.status).toBe(200);

    clock.now = (): Date => new Date(loginTimeMs + (SESSION_MAX_AGE_SECONDS - 1) * 1000);
    const justBeforeExpiry = await getUsers(buildRequest('/api/users', { cookie }));
    expect(justBeforeExpiry.status).toBe(200);

    clock.now = (): Date => new Date(loginTimeMs + SESSION_MAX_AGE_SECONDS * 1000);
    const atExpiry = await getUsers(buildRequest('/api/users', { cookie }));
    expect(atExpiry.status).toBe(401);
    const body: unknown = await atExpiry.json();
    expect(body).toMatchObject({ code: ERROR_CODE.UNAUTHENTICATED });
  });

  // 시나리오: I01-rate-limit-429
  // 검증 내용: 동일 IP/계정 5회 연속 로그인 실패 후 6번째 요청에서 429 RATE_LIMITED 차단 검증
  // 예상 결과: 6번째 요청 status 429, body.code === 'RATE_LIMITED', Cache-Control: no-store
  it('I01: 로그인 실패 제한 도달 시 429와 RATE_LIMITED 코드를 반환한다', async () => {
    const ip = nextTestIp();
    const targetUsername = fixtures.userB.username;

    for (let attempt = 0; attempt < LOGIN_MAX_FAILURES; attempt += 1) {
      const failed = await rawCredentialsPost(targetUsername, 'WrongPassword999!', { ip });
      expect(hasSessionCookie(failed.cookie)).toBe(false);
    }

    const blocked = await rawCredentialsPost(targetUsername, TEST_PASSWORD, { ip });
    expect(blocked.response.status).toBe(429);
    expect(blocked.response.headers.get('Cache-Control')).toBe('no-store');
    const body: unknown = await blocked.response.json();
    expect(body).toMatchObject({ code: ERROR_CODE.RATE_LIMITED });
  });

  // 시나리오: I01-password-utf8-byte-boundary
  // 검증 내용: 멀티바이트 한글 비밀번호의 UTF-8 72바이트(24자) 허용 및 73바이트(24자+'a') 거부 검증
  // 예상 결과: 72바이트 로그인 성공(세션 발급), 73바이트 로그인 실패(세션 미발급)
  it('I01: 비밀번호는 UTF-8 72바이트까지 허용하고 73바이트는 거부한다', async () => {
    const exact72BytePassword = '가'.repeat(24);
    const over73BytePassword = `${exact72BytePassword}a`;
    const boundaryUser = await createUserFixture({
      username: `utf8_user_${Date.now()}`,
      password: exact72BytePassword,
    });

    const allowedCookie = await createAuthCookie(boundaryUser.username, exact72BytePassword, nextTestIp());
    expect(hasSessionCookie(allowedCookie)).toBe(true);

    const rejected = await rawCredentialsPost(boundaryUser.username, over73BytePassword, {
      ip: nextTestIp(),
    });
    expect(hasSessionCookie(rejected.cookie)).toBe(false);
  });
});
