# Web Common (공통 레이아웃·헤더·Axios·UI 기반) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-ui-ux.md §8](../../human_docs/frontend/dsm-task-manager-ui-ux.md), [dsm-task-manager-frontend-architecture.md §1~5·§7](../../human_docs/frontend/dsm-task-manager-frontend-architecture.md))
- 화이트 기반 간결한 업무용 UI, 블루 강조색. PC 우선, 모바일 기본 대응.
- 상태 색상·텍스트 병기: `PENDING` 회색(미진행), `IN_PROGRESS` 파란색(진행중), `COMPLETED` 초록색(완료).
- 상단 헤더(`AppHeader`): 서비스명, 업무 목록, 관리자 전용 대시보드 메뉴, 로그인 사용자 및 로그아웃.
- Axios: 공통 설정은 인증 만료 및 오류 형식 처리에 한정. **조회 타임아웃 10초, 변경 요청 15초.** 변경 요청 자동 재시도 금지.
- HTTP 상태별 안내: 400(필드 오류), 401(재로그인), 403(권한), 404(존재하지 않음/삭제), 409(최신 확인), 429(잠시 후 재시도), 500·통신 오류(실패·수동 재시도).
- 성공·실패 토스트, 모달 키보드 탐색·포커스·스크롤 복원, 사용자 입력 HTML 직접 렌더링 금지.
- **Zustand 미설치** (React 로컬 상태 우선, 필요 시에만 추후 도입). 차트·실시간·캐싱 라이브러리 없음.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
모든 페이지가 공유하는 루트 레이아웃·헤더·Axios 인스턴스·오류 변환·상태 배지·토스트와 최소한의 shadcn/ui 기반 공통 컴포넌트를 제공한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/
├── app/
│   ├── layout.tsx                        # 루트 레이아웃, metadata(robots: noindex/nofollow)/viewport, <ToastProvider />
│   ├── icon.svg                          # 파비콘
│   ├── globals.css                       # Tailwind v4 + 화이트/블루 디자인 토큰
│   └── (protected)/layout.tsx            # 서버 세션 확인(미인증 → /login?reason=session-expired) + 세션 만료 배너·헤더·본문·푸터
├── components/web/                       # 실제 공유되는 웹 공통 UI만 배치
│   ├── app-header.tsx                    # AppHeader (로그아웃 요청 상태 소유)
│   ├── session-expired-banner.tsx        # 401 세션 만료 재로그인 안내 배너
│   ├── status-badge.tsx                  # StatusBadge (회색/파란색/초록색 + 텍스트 병기)
│   ├── toast-provider.tsx                # 토스트 프로바이더
│   └── ui/                               # 필요한 shadcn/ui 컴포넌트만 생성 (button, card, input, label, dialog, select[커스텀 화살표], textarea; 버튼 sm h-8/md h-10/lg h-11)
└── lib/
    ├── api/
    │   ├── axios-client.ts               # apiClient (기본 timeout: READ_TIMEOUT_MS), SESSION_EXPIRED_EVENT
    │   └── api-error.ts                  # parseApiError(err), isCanceledError(err) → NormalizedApiError
    ├── constants/ui.constants.ts         # STATUS_META Map, STATUS_ACTION_LABEL Map, APP_NAME, ROUTE_PATHS, LOGIN_SESSION_EXPIRED_PATH, SESSION_EXPIRED_QUERY_KEY, SESSION_EXPIRED_QUERY_VALUE, READ_TIMEOUT_MS=10000, WRITE_TIMEOUT_MS=15000, AUTH_ERROR_MESSAGES, API_ERROR_MESSAGES, TASK_MESSAGES
    └── utils.ts                          # cn() 클래스 병합 유틸
```

### 🛠️ 개발 단계
1. **ui.constants.ts:** `STATUS_META = new Map([['PENDING',{label:'미진행',badgeClass:...}],['IN_PROGRESS',{label:'진행중',...}],['COMPLETED',{label:'완료',...}]])`, `ROUTE_PATHS = { ROOT:'/', LOGIN:'/login', TASKS:'/tasks', DASHBOARD:'/dashboard' }`, `READ_TIMEOUT_MS = 10_000`, `WRITE_TIMEOUT_MS = 15_000`.
2. **axios-client.ts:**
   - `baseURL: ''`, `headers: { 'Content-Type': 'application/json' }`, 기본 `timeout: READ_TIMEOUT_MS`.
   - 변경 요청 헬퍼 또는 각 호출에서 `timeout: WRITE_TIMEOUT_MS` 명시. 자동 재시도 인터셉터 금지.
   - 응답 인터셉터: `401`이면 로그인 화면 안내 트리거(콜백/이벤트)만 수행하고 **입력 상태를 파괴하는 강제 즉시 이동은 피함** — 사용자가 재로그인 안내를 인지하고 `/login`으로 이동할 수 있게 처리.
3. **api-error.ts:** Axios 에러 → `{ status, code, message, fieldErrors?, isNetworkError, isTimeout }` 정규화. 5xx(`status >= 500`) 응답은 본문 메시지와 무관하게 항상 기본 안내 문구로 치환하며, 비정형 응답·네트워크·타임아웃 오류도 기본 안내 문구로 변환한다.
4. **AppHeader:** Server Layout에서 전달받은 `{ displayName, role }` Props 수신.
   - 메뉴: 서비스명(`ROUTE_PATHS.TASKS`), 업무 목록, **`role === 'ADMIN'`일 때만 대시보드**.
   - 로그아웃 버튼 클릭 중 비활성화(`isLoggingOut`), `signOut({ redirectTo: '/login' })` 호출, 실패 시 오류 토스트.
5. **시간·경과 포맷:** `src/shared/time/format.ts`(api-common 소유)를 재사용한다.
   - `formatKstDateTime(iso)` → `YYYY-MM-DD HH:mm` (한국시간).
   - `formatElapsed(seconds)` → `< 60초`면 `'1분 미만'`, 이상이면 일·시간·분 조합(0인 단위 생략, U03 및 구현 기준 확정).
   - 마감일 `dueDate`는 변환 없이 `YYYY-MM-DD` 그대로 출력.
6. **모달 공통 규칙:** shadcn/ui(Radix Dialog)를 활용해 Tab 포커스 트랩, Esc 닫기, 닫힌 뒤 트리거 버튼으로 포커스 복원, 배경 스크롤 잠금·해제를 기본 보장한다.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** Next.js App Router + React + Tailwind CSS + shadcn/ui + Axios 전용. Zustand·React Query·SWR·차트 라이브러리·다크모드 도입 금지.
- **[하드코딩 금지]:** 경로·상태 라벨/색상·타임아웃·오류 안내 문구는 `ui.constants.ts` 또는 `STATUS_META` Map 사용.
- `dangerouslySetInnerHTML`, `innerHTML` 사용 금지(XSS 방어).
- `components/web/`에 기능 전용 상태·비즈니스 로직·빈 래퍼 컴포넌트 생성 금지.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **U03(표시 포맷):** `formatElapsed` — null/미표시 경계, 0초·59초 `'1분 미만'`, 60초 `'1분'`, 일·시간·분 조합. `formatKstDateTime` — UTC 자정 경계 KST 변환. 마감일 문자열 그대로 보존.
- **E06(공유):** 세션 만료(401) 시 재로그인 안내 표시, XSS 형태의 업무명·메모가 스크립트 실행 없이 텍스트로 렌더링.
- **E05(공유):** 로그아웃 중 중복 클릭 방어, 헤더가 다른 기능 입력 상태를 초기화하지 않음.
- **M01(수동):** PC·모바일 레이아웃, 상태 색상+텍스트 병기, 키보드 탐색·포커스 복원·스크롤 복원.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.

