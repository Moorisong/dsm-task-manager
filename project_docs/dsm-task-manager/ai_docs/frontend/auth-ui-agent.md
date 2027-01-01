# Auth UI (진입·로그인·보호 라우팅) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-ui-ux.md §1~2](../../human_docs/frontend/dsm-task-manager-ui-ux.md), [dsm-task-manager-frontend-architecture.md §7.1~7.2](../../human_docs/frontend/dsm-task-manager-frontend-architecture.md))
- `/`: 인증 여부에 따라 `/login` 또는 `/tasks`로 서버 리다이렉트.
- `/login`: 미인증 전용, 인증 시 `/tasks`로 이동. 중앙 정렬 폼(아이디, 비밀번호, 로그인 버튼).
- 성공 시 `/tasks` 이동, 실패 시 일반화된 오류 안내(계정 존재 여부 미노출). 제출 중 중복 요청 차단.
- 로그인 제한(429) 시 잠시 후 재시도 안내.
- 비밀번호는 **공백 변경(trim) 금지**, UTF-8 72바이트 초과 거부.
- 회원가입·소셜 로그인·비밀번호 찾기 제외.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
서버 기준 접근 제어와 안전한 로그인 폼, 세션 만료 후 재로그인 안내 흐름을 제공한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/
├── page.tsx                              # Server Component: getCurrentUser() → redirect('/tasks' | '/login')
├── login/
│   ├── page.tsx                          # Server Component: 인증 시 redirect('/tasks'), 아니면 <LoginForm initialSessionExpired />
│   └── login-form.tsx                    # 'use client' LoginForm (입력값·오류·제출 상태 소유)
└── (protected)/
    ├── layout.tsx                        # 미인증 시 redirect('/login?reason=session-expired') — web-common 연동
    └── dashboard/page.tsx                # (dashboard-ui) role !== 'ADMIN' → redirect('/tasks')
```

### 🛠️ 개발 단계
1. **login-form.tsx 소유 상태:** `username`, `password`, `errorMessage`, `fieldErrors`, `isSubmitting`.
2. **제출 흐름:**
   1) `isSubmitting`이면 즉시 return(중복 제출 차단).
   2) `loginSchema.safeParse({ username, password })` (`src/shared/auth/login.schema.ts` 재사용 — **password trim 금지**). 실패 시 `fieldErrors` 표시, 첫 오류 필드(`username` 우선, 아니면 `password`)로 포커스 이동 및 **입력값 보존**.
   3) `signIn('credentials', { username, password, redirect: false })` 호출.
   4) 결과 처리:
      - 성공(`!result?.error && result?.ok`) → `router.replace('/tasks')` 및 `router.refresh()`.
      - `result?.code === 'rate_limited'` 또는 `429` → "로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요."
      - 그 외 오류 → "아이디 또는 비밀번호를 확인해 주세요." (계정 존재 여부 비노출).
      - 예외(`catch`) → `API_ERROR_MESSAGES.INTERNAL` 표시.
   5) 실패 시 아이디·비밀번호 입력값 모두 유지, `isSubmitting = false`.
3. **세션 만료 쿼리:** `LoginPage`가 `?reason=session-expired`를 파싱해 `initialSessionExpired` prop으로 전달하며, 로그인 오류(`errorMessage`)가 없을 때 로그인 폼 상단에 "세션이 만료되었습니다. 다시 로그인해 주세요." 안내 표시.
4. **접근성:** `<form noValidate>` + `<label htmlFor>` + `autoComplete="username"` / `"current-password"`, 오류 영역 `role="alert"`. 각 입력 필드 `onChange` 시 해당 필드 오류를 즉시 해제하며 `aria-invalid`·`aria-describedby`로 오류 메시지 ID를 연결한다.
5. **Auth.js 429 전달:** `src/app/api/auth/[...nextauth]/route.ts`에서 `x-auth-return-redirect: 1` 처리 및 `code=rate_limited` 응답의 429 JSON 매핑을 구현해 클라이언트 `signIn()` 결과에 전달한다.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** Next.js App Router + Auth.js 클라이언트 `signIn` 전용. 별도 로그인 API 호출·로컬 스토리지 토큰 저장 금지.
- **[하드코딩 금지]:** 경로·오류 문구는 상수화.
- 비밀번호를 콘솔·URL 쿼리·상태 디버깅으로 노출하지 않는다.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **U01(로그인 부분):** `loginSchema` — 필수값 누락, 비밀번호 앞뒤 공백 보존, UTF-8 72바이트 허용/73바이트 거부.
- **E02(공유):** 미인증 상태로 `/tasks`, `/dashboard` 직접 접근 시 `/login` 이동. 일반 사용자가 `/dashboard` 접근 시 `/tasks` 이동.
- **E06:** 세션 만료 후 보호 API 호출 → 재로그인 안내 및 재로그인 성공 시 정상 이용.
- **E05(공유):** 로그인 버튼 연속 클릭 시 중복 요청 차단.
- **M01:** 모바일·PC 중앙 정렬 로그인 폼, 키보드 Enter 제출 및 오류 포커스/알림.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.

