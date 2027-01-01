# Auth (Auth.js·bcrypt·로그인 제한) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-api.md §4](../../human_docs/backend/dsm-task-manager-api.md))
- 사전 생성 계정 로그인(회원가입·소셜·비밀번호 찾기 없음). Auth.js Credentials 기본 인터페이스 사용, 별도 로그인 API 중복 구현 금지.
- 로그인: 계정 조회 및 bcrypt 해시 검증, 세션 발급. 실패 시 **계정 존재 여부를 드러내지 않는 일반화된 메시지**.
- 비밀번호: trim 금지, UTF-8 72바이트 초과 거부.
- JWT 세션: **최초 로그인부터 최대 8시간, 갱신으로 연장 불가**, 만료 시 재로그인. HTTPS `Secure`·`HttpOnly`·`SameSite` 쿠키.
- 로그인 실패 제한: 계정 및 IP 기준 5회/15분, 단일 PM2 프로세스 메모리. 계정 또는 IP 하나라도 5회 도달 시 제한 시작부터 15분 차단. 성공 시 **계정 기록만** 초기화(IP 유지). 만료 항목 정리. IP는 Nginx가 덮어쓴 헤더만 신뢰. 재시작 시 초기화 한계 명시.
- 429 `RATE_LIMITED`. Auth.js 자체 응답은 기본 규격 유지, UI에서 일반화 오류로 변환.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
인증·세션 정책과 로그인 실패 제한을 서버에서 강제하고 다른 모듈에는 `auth()` 세션과 `getCurrentUser()`(user-agent)만 공개한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/auth.ts                                 # NextAuth 설정: { handlers, auth, signIn, signOut }
src/app/api/auth/[...nextauth]/route.ts     # GET=handlers.GET, POST=제한 검사 래퍼 → handlers.POST
src/server/auth/
├── auth.constants.ts      # SESSION_MAX_AGE_SECONDS=8*60*60, LOGIN_MAX_FAILURES=5,
│                          # LOGIN_WINDOW_MS=15*60*1000, LOGIN_BLOCK_MS=15*60*1000, BCRYPT_COST=10, CLIENT_IP_HEADER='x-real-ip',
│                          # UNKNOWN_CLIENT_IP, LOGIN_CALLBACK_PATH, GENERIC_LOGIN_ERROR, RATE_LIMITED_MESSAGE, RATE_LIMITED_CODE
├── password.ts            # hashPassword(), verifyPassword() (72바이트 검사 포함), getDummyHash()
├── login-rate-limiter.ts  # createLoginRateLimiter({ now }) 순수 로직 + 프로세스 단일 인스턴스
├── client-ip.ts           # getClientIp(headers) — CLIENT_IP_HEADER만 사용
├── credentials.ts         # authorizeCredentials(input, headers) — Auth.js authorize 본체
└── session-policy.ts      # isLoginExpired(loginAtSec, nowSec) — 절대 만료 판정
src/types/next-auth.d.ts   # Session.user.id/role, User.id/role, JWT.role/loginAt 타입 확장
```

### 🛠️ 개발 단계
1. **password.ts:** `bcrypt`(`^6.0.0`, Node 22 환경 적용). `verifyPassword(plain, hash)`는 72바이트 초과면 bcrypt 호출 없이 false. 계정 미존재 시에도 런타임 랜덤 문자열을 해싱·캐시하는 `getDummyHash()`와 비교해 응답 시간 차이로 존재 여부가 노출되지 않게 한다.
2. **login-rate-limiter.ts (가상 시각 주입):**
   - 저장소 `Map<string, { failures: number; windowStart: number; blockedUntil: number | null; inFlight: number }>`, 키 `account:${username}` / `ip:${ip}`.
   - `isBlocked(username, ip)`: 두 키 중 하나라도 `blockedUntil > now`이거나 `failures + inFlight >= LOGIN_MAX_FAILURES`이면 true.
   - `recordFailure(username, ip)`: 각 키에 대해 `now - windowStart > LOGIN_WINDOW_MS`면 카운트 리셋 → `failures += 1` → `failures >= 5`이면 `blockedUntil = now + LOGIN_BLOCK_MS`.
   - `recordSuccess(username)`: 진행 중 요청(`inFlight === 0`)이 없으면 `account:` 키를 즉시 삭제하고, `inFlight > 0`이면 실패 카운트·차단만 초기화한 뒤 모든 진행 중 요청 종료 시 삭제한다(IP 유지).
   - `sweepExpired()`: 차단 만료 또는 윈도 만료 항목 삭제. 각 공개 메서드 진입 시 호출(타이머·`setInterval` 금지 → 자원 누수 방지).
   - 동시 인증은 계정·IP 양쪽의 진행 중 검증 슬롯을 첫 await 전에 동기적으로 예약한다. 실패 횟수 + 예약 수가 5에 도달하면 추가 검증을 일시 거절(429)하며, 실제 5회 실패에 도달한 시점부터만 15분 차단한다. 예약은 성공·실패·예외 모두 finally에서 해제하고 실패 기록/성공 초기화와 해제를 동기적으로 처리한다. 진행 중 예약은 만료 정리로 삭제하지 않는다. 이미 차단된 키의 차단 종료 시각은 연장하지 않는다. POST 래퍼의 사전 검사는 예약을 중복 생성하지 않으며 authorize가 최종 예약을 소유한다. 동시 제한 오류도 실제 HTTP 429로 전달되는지 확인한다.
   - 프로세스 단일 인스턴스는 `globalThis` 캐시(개발 HMR 중복 방지).
3. **client-ip.ts:** `headers.get('x-real-ip')`만 사용(`X-Forwarded-For` 등 외부 전달 헤더 무시). 값이 없으면 고정 키 `'unknown'`(앱은 127.0.0.1 바인딩이라 운영에서는 항상 Nginx 경유).
4. **credentials.ts — `authorizeCredentials`:**
   1) `loginSchema.safeParse` 실패 → `null`
   2) `loginRateLimiter.reserveAttempt(username, ip)`가 `null`이면 `RateLimitedSignin`(`CredentialsSignin` 확장, `code='rate_limited'`) throw
   3) `prisma.user.findUnique({ where: { username } })` 조회; 미존재 시 `verifyPassword(password, await getDummyHash())` 후 `reservation.fail()` → `null`
   4) `verifyPassword(password, user.passwordHash)` 실패 시 `reservation.fail()` → `null`
   5) 성공 시 `reservation.succeed()` 후 `{ id, name: user.displayName, role }` 반환
   6) `finally`에서 `reservation.release()` 호출
5. **auth.ts:**
   - `trustHost: true`, `session: { strategy: 'jwt', maxAge: SESSION_MAX_AGE_SECONDS, updateAge: SESSION_MAX_AGE_SECONDS }`, `pages: { signIn: '/login' }`.
   - `callbacks.jwt`: 현재 시각 계산 시 `clock.now()`(`src/server/tasks/clock.ts`)를 사용한다. 최초 로그인 시 `token.sub = user.id`, `token.role`, `token.loginAt = nowSec`. 이후 `isLoginExpired(token.loginAt, nowSec)`면 `null` 반환(세션 무효화) — 갱신(rolling)이 쿠키 만료를 늘려도 **절대 8시간**을 넘지 못함.
   - `callbacks.session`: `session.user.id`, `session.user.role` 노출(UI 표시용). **API 권한 판단은 DB 재조회(user-agent `getCurrentUser`)로만** 수행.
   - 쿠키: `AUTH_URL`이 https면 `sessionToken`·`callbackUrl`은 `__Secure-`, `csrfToken`은 `__Host-` 접두 쿠키(`Secure`·`HttpOnly`·`SameSite=Lax`, `path: '/'`). `AUTH_SECRET` env 필수.
6. **route.ts POST 래퍼 (HTTP 429):** 요청 경로가 `/api/auth/callback/credentials`이면 `request.clone().formData()`에서 `username`을 읽고 `getClientIp`로 IP를 구해 `isBlocked`이면 `429 {code:'RATE_LIMITED', message}` 반환(`x-auth-return-redirect: 1` 헤더가 있으면 `url` 필드 포함), 아니면 `handlers.POST`에 위임. 이후 `handlers.POST` 반환 응답의 `Location` 헤더 또는 JSON `body.url`에서 `code=rate_limited`를 감지(`isRateLimitedAuthResponse`)하면 동일하게 HTTP `429` JSON으로 변환한다. (`authorize` 내부 검사는 방어적 이중 검사로 유지)
7. **로그아웃:** `signOut()` 사용, 별도 API 구현 금지.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** Auth.js(Credentials, JWT) + bcrypt 전용. DB 세션 테이블·OAuth·외부 Redis 도입 금지(다중 프로세스 확장은 범위 밖).
- **[하드코딩 금지]:** 제한 횟수·시간·bcrypt cost·IP 헤더·오류 메시지/코드는 `auth.constants.ts`에서, 쿠키 정책(`useSecureCookies`, 접두어, `httpOnly`/`sameSite`/`path`/`secure`)은 `src/auth.ts`에서 정의. 비밀값은 env.
- 비밀번호·해시·JWT·쿠키 값 로그 금지. 실패 메시지는 "아이디 또는 비밀번호를 확인해 주세요." 단일 문구로 통일(상수화).

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **U04 로그인 제한(가상 시각):** 계정 기준 5회 실패 후 제한(다른 IP여도), IP 기준 5회 실패 후 제한(다른 계정이어도), 4회까지는 허용, 제한 시작 후 15분 경과 시 해제(14분 59초는 유지), 성공 시 계정 기록만 초기화·IP 기록 유지, 만료 항목 정리 후 Map 크기 감소.
- **I01 인증(통합):** 올바른 관리자/일반 계정 로그인 성공, 잘못된 비밀번호·없는 계정은 동일한 실패 응답, 로그아웃 후 보호 API 401, 최초 로그인 기준 8시간 경과 시 401(중간 갱신 요청이 있어도 연장 불가), 위조·무효 토큰 401, 제한 도달 시 429, 비밀번호 UTF-8 72바이트 허용·73바이트 거부.
- **I13 일부:** `X-Forwarded-For`·`Forwarded` 등 외부 전달 헤더를 바꿔도 IP 키가 변하지 않아 제한 우회 불가(앱은 Nginx가 덮어쓴 `x-real-ip`만 사용, Nginx 덮어쓰기 자체는 M03에서 확인), SQL injection 문자열 아이디로 인증 우회 불가, 로그에 비밀번호·세션 미포함.
- 가짜 구현 금지(특정 아이디만 성공시키는 분기 금지), 각 테스트 상단 시나리오 ID·예상 결과 주석.
