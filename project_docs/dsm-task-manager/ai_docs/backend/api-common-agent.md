# API Common (공유 계약·Route Handler 공통) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-api.md](../../human_docs/backend/dsm-task-manager-api.md), [dsm-task-manager-backend.md](../../human_docs/backend/dsm-task-manager-backend.md))
- 처리 흐름: HTTP 요청 → Route Handler → 인증·입력 검증 → Service 권한·업무 규칙 → Prisma → 응답.
- Route Handler는 HTTP 처리만, Service가 업무 규칙 소유. Repository 추상화 금지.
- 오류 본문 `{code, message, fieldErrors?}` 통일, 코드: `VALIDATION_ERROR(400)`, `UNAUTHENTICATED(401)`, `FORBIDDEN(403)`, `NOT_FOUND(404)`, `CONFLICT(409)`, `RATE_LIMITED(429)`, `INTERNAL_ERROR(500)`.
- 보호 API: `Cache-Control: no-store`, 서버에서 현재 사용자·역할을 DB 조회, 변경 요청 Origin 검증(불일치 403), 알 수 없는 필드 거부(400), 내부 스택·비밀정보 미응답.
- 로그: 요청 식별자·작업 유형·업무 ID·오류 코드만. 비밀번호·세션·웹훅 URL·메모 기록 금지.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
프론트·백엔드가 병렬 개발할 수 있도록 **공유 계약(`src/shared/**`)의 단일 소유자** 역할을 하고, 모든 Route Handler가 재사용하는 오류·가드·로깅 공통 모듈을 제공한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/shared/                         # 클라이언트·서버 공용 (서버 전용 import 금지)
├── api/error-codes.ts              # ERROR_CODE 상수, HTTP_STATUS_BY_CODE Map, ApiErrorBody 타입
├── auth/login.schema.ts            # loginSchema, PASSWORD_MAX_BYTES=72, utf8ByteLength()
├── task/task-status.ts             # TASK_STATUS, NEXT_STATUS Map, PREVIOUS_STATUS Map, getNextStatus(), getPreviousStatus(), canTransition()
├── task/task.schemas.ts            # 필드·요청 Zod 스키마 (아래 표)
├── task/task.types.ts              # TaskSummary, TaskDetail, NotificationResult
├── user/user.types.ts              # UserSummary
├── dashboard/dashboard.types.ts    # DashboardTotals, AssigneeWorkload, DashboardResponse
└── time/
    ├── date-only.ts                # isValidDateOnly(), toDateOnlyString(), fromDateOnlyString(), getTodayKstDateOnly(), isPastDueDate(), isDueDateAllowedForCreate(), isDueDateAllowedForUpdate()
    ├── elapsed.ts                  # computeElapsedSeconds(startedAt, completedAt)
    └── format.ts                   # formatKstDateTime(iso), formatElapsed(seconds)
src/server/config/env.ts            # 서버 env Zod 검증 ('server-only')
src/server/http/
├── app-error.ts                    # class AppError(code, message, fieldErrors?)
├── respond.ts                      # NO_STORE_CACHE_CONTROL, jsonOk(data, status), noContent(), toErrorResponse(err, ctx)
├── origin.ts                       # getAllowedOrigins(authUrl, nodeEnv), assertSameOrigin(request)
├── parse.ts                        # parseJsonBody(request, schema), parseQuery(url, schema)
├── logger.ts                       # logServerError({requestId, action, taskId?, code})
└── with-api-handler.ts             # withApiHandler({ access, mutation, action }, handler), withDynamicApiHandler(...)
```

### 🛠️ 개발 단계
1. **공유 Zod 스키마 (`task.schemas.ts`, `login.schema.ts`)** — 모든 요청 스키마는 `.strict()` (알 수 없는 필드 → 400).

| 스키마 | 규칙 |
| :-- | :-- |
| `uuidSchema` | `z.string().uuid()` |
| `titleSchema` | `z.string().trim().min(1).max(100)` (상수 `TITLE_MAX_LENGTH=100`) |
| `memoSchema` | `z.string().max(2000).nullable().optional()` → `''`/`undefined`는 `null`로 변환 (`MEMO_MAX_LENGTH=2000`) |
| `dueDateSchema` | `/^\d{4}-\d{2}-\d{2}$/` + `isValidDateOnly()`(UTC 재조립 왕복 일치, 윤년 검증), 달력 유효성만 검사(KST 오늘 기준 과거 마감일 차단은 `date-only.ts`의 `isDueDateAllowedForCreate`/`isDueDateAllowedForUpdate`와 `PAST_DUE_DATE_MESSAGE`로 서비스·UI에서 수행) |
| `versionSchema` | `z.number().int().min(0)` |
| `createTaskSchema` | `{title, assigneeId, dueDate, memo, requestId}` |
| `updateTaskSchema` | `{title, assigneeId, dueDate, memo, version}` |
| `deleteTaskSchema` | `{version}` |
| `changeStatusSchema` | `{status: 'IN_PROGRESS' \| 'COMPLETED', version}` |
| `taskListQuerySchema` | `{assigneeId?: uuid}` |
| `loginSchema` | `{username: min(1), password: min(1) & utf8ByteLength ≤ 72}` — **trim 금지** |

2. **DTO 타입 (`task.types.ts` 등)** — 시각은 UTC ISO 문자열, 없으면 `null`.
```ts
type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
interface UserSummary { id: string; displayName: string }
interface TaskSummary { id: string; title: string; assigneeId: string; assigneeName: string;
  dueDate: string; status: TaskStatus; version: number }
interface TaskDetail extends TaskSummary { memo: string | null; startedAt: string | null;
  completedAt: string | null; elapsedSeconds: number | null; createdAt: string }
type NotificationResult = 'sent' | 'failed' | null;
interface DashboardTotals { total: number; pending: number; inProgress: number; completed: number; remaining: number }
interface AssigneeWorkload extends DashboardTotals { assigneeId: string; assigneeName: string }
interface DashboardResponse { totals: DashboardTotals; assignees: AssigneeWorkload[] }
interface ApiErrorBody { code: ErrorCode; message: string; fieldErrors?: Record<string, string[]> }
```
3. **task-status.ts:** `NEXT_STATUS = new Map([['PENDING','IN_PROGRESS'],['IN_PROGRESS','COMPLETED']])`, `canTransition(from, to)`는 Map 조회 결과 일치 시에만 true(완료 재전이·역행·건너뛰기 false). `getPreviousStatus(to)`는 동일 NEXT_STATUS에서 역방향 조회하며 독립 전이 상수는 정의하지 않는다.
4. **time 유틸:** `date-only.ts`는 달력 유효성(`isValidDateOnly`)과 UTC 자정 왕복 변환(`toDateOnlyString`, `fromDateOnlyString`) 외에 KST 오늘 날짜(`getTodayKstDateOnly`), 과거 마감일 판정(`isPastDueDate`), 신규·수정 허용 여부(`isDueDateAllowedForCreate`, `isDueDateAllowedForUpdate`)를 제공한다. `computeElapsedSeconds`는 `Math.floor((completed - started) / 1000)`, 하나라도 null이면 null. `formatKstDateTime`은 `Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', ... })`로 `YYYY-MM-DD HH:mm`. `formatElapsed`: `< 60초 → '1분 미만'`, 이상이면 일·시간·분 계산 후 **0인 단위 생략**(예: `1일 3분`, `2시간`) (U03 및 `src/shared/time/format.ts` 구현 기준 확정).
5. **env.ts:** `DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL`(필수), `DISCORD_WEBHOOK_URL`(선택; 없으면 알림 `failed`). 값은 절대 로그 출력 금지.
6. **origin.ts:** POST/PATCH/DELETE에서 `Origin` 헤더를 검증해 불일치/누락 시 `AppError(FORBIDDEN)`. 개발 환경(`NODE_ENV === 'development'`)에서 `AUTH_URL`이 `http:` 로컬 루프백이면 동일 포트의 `localhost`/`127.0.0.1` 별칭을 모두 허용하고, 운영(`production`)·테스트(`test`)는 설정된 `AUTH_URL` Origin만 엄격 허용.
7. **parse.ts:** JSON 파싱 실패 → `VALIDATION_ERROR`(`fieldErrors` 없음), Zod 실패 → `VALIDATION_ERROR` + `fieldErrors`(`error.flatten().fieldErrors`). 알 수 없는 키는 `fieldErrors`에 해당 키로 표시. `parseQuery`는 동일 쿼리 파라미터가 중복 전달되면 `400 VALIDATION_ERROR`를 반환한다.
8. **with-api-handler.ts:** 정적 라우트용 `withApiHandler`와 동적 세그먼트용 `withDynamicApiHandler`를 export한다. 처리 순서 고정:
   1) `requestId = crypto.randomUUID()` 2) (동적 라우트) `paramsPromise` 선행 await 3) `mutation`이면 Origin 검증 4) `getCurrentUser(request)`(user-agent) → 없으면 401 5) `access === 'admin'`이고 `role !== 'ADMIN'`이면 403 6) handler(ctx: `{ request, user, requestId, params }`) 7) 성공/오류 응답 모두 `Cache-Control: no-store`.
   - `AppError` → 매핑 상태 코드 응답. 예상 못한 오류(`INTERNAL_ERROR` 500)는 `respond.ts`의 `toErrorResponse`에서 `logServerError({code:'INTERNAL_ERROR'})`를 기록하고 500 `{code:'INTERNAL_ERROR', message:'일시적인 오류가 발생했습니다.'}`를 반환한다(스택·Prisma 메시지 미노출). 409 `CONFLICT` 로그는 업무 command 라우트(`POST /api/tasks`, `PATCH/DELETE /api/tasks/:id`)에서 기록하며, 403 `FORBIDDEN` 및 `PATCH /api/tasks/:id/status`의 409는 현재 구현에서 로그를 남기지 않는다.
9. **logger.ts:** `console.error(JSON.stringify({ level, requestId, action, taskId, code }))` 형태 고정 필드만 허용(임의 객체·에러 원문 전달 금지).

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지. 스키마가 커지면 `task.schemas.ts`를 필드/요청으로 분리.
- **[플랫폼 락]:** Next.js Route Handlers 전용. Express·별도 서버·tRPC·GraphQL 도입 금지.
- **[하드코딩 금지]:** 오류 코드·상태 코드·길이 제한은 상수/Map으로만 참조. `src/shared`는 `server-only` 모듈·Prisma를 import하지 않는다(클라이언트 번들 보호).
- 공유 계약 변경 시 영향받는 FE/BE 에이전트 문서와 `human_docs/backend/dsm-task-manager-api.md`를 동시 갱신(3-Way).

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **U01 입력 경계:** 업무명 공백만/0/1/100/101자, 메모 0/2000/2001자, 잘못된 UUID, 잘못된 날짜(`2027-02-29`, `2027-13-01`, `2027-1-1`), 윤년 `2028-02-29` 허용, KST 오늘 기준 등록·변경 시 과거 날짜 금지(만료 업무 기존 날짜 유지 허용), 빈 메모 → `null`, 알 수 없는 필드 거부, 로그인 비밀번호 72바이트 허용·73바이트(다국어 포함) 거부·공백 보존.
- **U02 상태 전이:** `canTransition` 정방향 인접만 true.
- **U03 시간 계산:** null 처리, 정수 초 내림, 59초 → '1분 미만', 60초 → '1분', 일·시간·분 조합, UTC→KST(`2026-12-31T15:30:00Z` → `2027-01-01 00:30`), 날짜 전용 문자열 보존.
- **U05(환경별 Origin 정책):** `getAllowedOrigins`가 개발 환경 로컬 루프백 별칭만 허용하고 운영·테스트 환경은 `AUTH_URL` Origin만 엄격 허용.
- **I02 권한(공통 부분):** 모든 보호 API 미인증 401, 일반 사용자 admin 엔드포인트 403.
- **I13 신뢰 경계:** 잘못된/누락 Origin 변경 요청 403 및 DB 무변경, 변조 필드(`role`, `status`, `startedAt`, `deletedAt` 등) 포함 요청 400, 오류 응답·로그에 해시·세션·웹훅 URL·메모 미포함.
- **I14 장애:** DB 연결 실패 시 500 `INTERNAL_ERROR` 표준 본문, 스택 미노출, `no-store` 헤더.
- 가짜 구현 금지, 각 테스트 상단 시나리오 ID·예상 결과 주석.

