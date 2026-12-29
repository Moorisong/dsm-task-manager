# DSM 미니 업무관리 웹앱 — HTTP API 및 데이터 계약

## 1. 엔드포인트

인증은 Auth.js Credentials 기본 인터페이스(`/api/auth/*`)를 사용하며 별도 로그인 API를 중복 구현하지 않는다. 아래 업무 API는 JSON을 사용한다.

| Method / URL | 권한 | 입력 | 성공 응답 |
| :-- | :-- | :-- | :-- |
| `GET /api/users` | 인증 | 없음 | `200 {users: UserSummary[]}` |
| `GET /api/tasks` | 인증 | `assigneeId` 선택 (쿼리) | `200 {tasks: TaskDetail[]}` |
| `GET /api/tasks/:id` | 인증 | `id` | `200 {task: TaskDetail}` |
| `POST /api/tasks` | 관리자 | `title, assigneeId, dueDate, memo, requestId` | `201 {task: TaskDetail}`, 동일 요청 재확인 `200` |
| `PATCH /api/tasks/:id` | 관리자 | `title, assigneeId, dueDate, memo, version` | `200 {task: TaskDetail}` |
| `DELETE /api/tasks/:id` | 관리자 | `version` (JSON body) | `204`, 본문 없음 |
| `PATCH /api/tasks/:id/status` | 관리자 또는 현재 담당자 | `status, version` | `200 {task: TaskDetail, notification}` |
| `GET /api/dashboard` | 관리자 | 없음 | `200 {totals, assignees}` |

## 2. 데이터 계약 (DTO)

| DTO | 필드 |
| :-- | :-- |
| `UserSummary` | `id`, `displayName` |
| `TaskSummary` | `id`, `title`, `assigneeId`, `assigneeName`, `dueDate`, `status`, `version` |
| `TaskDetail` | `TaskSummary` + `memo`, `startedAt`, `completedAt`, `elapsedSeconds`, `createdAt` |
| `DashboardTotals` | `total`, `pending`, `inProgress`, `completed`, `remaining` (정수 건수) |
| `AssigneeWorkload` | `assigneeId`, `assigneeName` + `DashboardTotals`와 동일 지표 |

- `memo` 및 시각은 없으면 `null`. `elapsedSeconds`는 완료 시 정수 초, 그 외 `null`.
- 시각은 UTC ISO 8601 문자열, `dueDate`는 `YYYY-MM-DD`.
- `status`: `PENDING` | `IN_PROGRESS` | `COMPLETED`.
- `notification`은 완료 요청에만 `sent` 또는 `failed`, 그 외 `null`.
- 비밀번호 해시·내부 요청 식별자(`requestId`)·삭제 시각(`deletedAt`)은 응답에서 제외한다.
- `GET /api/tasks`는 카드형 목록에서 메모·시간 정보를 추가 N+1 호출 없이 표시하기 위해 `TaskDetail[]`를 반환한다(단일 SQL `TASK_SELECT` 재사용). `GET /api/tasks/:id`는 수정 모달 진입·충돌 최신값 확인·카드 단건 재조회에 사용한다.
- 대시보드 `assignees`는 업무 없는 사용자도 0으로 반환한다.
- 정렬: 업무 목록은 마감일 오름차순 → id 오름차순. 담당자 목록은 `displayName` → `id` 순서. 페이지네이션은 제외한다.

## 3. 오류 계약

| HTTP | 오류 코드 | 조건 |
| :-- | :-- | :-- |
| 400 | `VALIDATION_ERROR` | 잘못된 입력·UUID·날짜·담당자, 알 수 없는 필드 |
| 401 | `UNAUTHENTICATED` | 세션 없음·만료 |
| 403 | `FORBIDDEN` | 역할·소유권·Origin 불일치 |
| 404 | `NOT_FOUND` | 존재하지 않거나 삭제된 업무 |
| 409 | `CONFLICT` | version 불일치, 잘못된 상태 전이, 요청 ID 재사용 충돌 |
| 429 | `RATE_LIMITED` | 로그인 요청 제한 |
| 500 | `INTERNAL_ERROR` | 예측하지 못한 서버·DB 오류 |

- 오류 본문은 `{code, message, fieldErrors?}`로 통일하며 `fieldErrors`는 필드명별 메시지 배열(`Record<string, string[]>`)이다.
- Auth.js 자체 인증 응답은 기본 규격을 유지하고 UI에서 일반화된 오류로 변환한다.

## 4. 보안 규칙

- 보호 API는 `Cache-Control: no-store`, 서버에서 현재 사용자 및 역할을 DB로 조회한다.
- 변경 요청(POST·PATCH·DELETE)은 설정된 서비스 Origin을 검증하고 불일치 시 403.
- 알 수 없는 입력 필드를 거부한다(400).
- **로그인 실패 제한:** 계정 및 IP 기준 5회/15분, 단일 PM2 프로세스 메모리 기반, 만료 항목 정리.
  - 계정 또는 IP 중 하나라도 5회 실패에 도달하면 제한 시작부터 15분간 차단한다.
  - 동시 인증은 계정·IP 검증 슬롯을 원자적으로 예약해 실패 횟수 제한을 우회하지 못하게 한다. 진행 중 슬롯이 한도에 도달하면 일시적으로 429를 반환하고 실제 실패 5회부터 15분 차단한다. 모든 종료 경로에서 예약을 해제한다.
  - 로그인 성공 시 해당 계정 실패 기록만 초기화하고 IP 기록은 유지한다.
  - IP는 신뢰 가능한 Nginx가 덮어쓴 헤더만 사용하며 외부 전달값을 신뢰하지 않는다.
  - 재시작 시 초기화되는 한계가 있으며 다중 프로세스 확장은 범위 밖이다.
- **세션:** JWT 세션, 최초 로그인부터 최대 8시간, 갱신으로 연장하지 않고 만료 시 재로그인. HTTPS `Secure`·`HttpOnly`·`SameSite` 쿠키.
- **비밀번호:** UTF-8 기준 72바이트 초과 입력 거부, bcrypt 해시 비교. 계정 존재 여부를 노출하지 않는다.

## 5. 쓰기 작업 및 외부 연동 세부 규격

### 5.1 등록 (멱등성)
- `requestId` 고유 제약으로 중복 생성을 차단한다.
- 동일 `requestId` + 동일 등록 내용 + `version=0` + 미삭제 조건을 모두 충족하면 기존 결과 `200` 반환.
- 다른 내용, version 증가 또는 삭제된 업무면 `409`.
- 응답 유실 후 기존 업무가 수정된 경우에는 `409` 및 목록 확인 안내로 처리한다.

### 5.2 수정·삭제·상태 변경 (원자적 갱신)
- `id`, `version`, `deletedAt=null` 조건으로 원자적 갱신. 일반 사용자 상태 변경은 `assigneeId` 조건도 포함한다. 상태 변경은 현재 상태 조건을 포함한다.
- 성공 시 `version` 1 증가. 실패 시 재조회하여 403/404/409를 구분한다.
- 수정·상태 변경의 성공 DTO는 조건부 갱신과 동일 트랜잭션에서 확보하고 커밋 이후 응답한다. 후속 수정·삭제가 성공 응답이나 완료 알림을 훼손하지 않게 한다. 등록 및 멱등 응답도 생성/판정에 사용한 행에서 구성한다.
- 삭제는 `deletedAt` 기록, 기존 데이터 유지.

### 5.3 상태 전이
- `PENDING → IN_PROGRESS`에서 `startedAt` 기록, `IN_PROGRESS → COMPLETED`에서 `completedAt` 기록.
- 상태 전이 정의는 공유 NEXT_STATUS 하나로 유지하고 역방향 조회는 파생한다.
- 서버 시각 사용, 기존 시각 덮어쓰기 금지. 중복 전이는 `409`, 알림 재전송 없음.

### 5.4 완료 알림
- DB 커밋 후 업무명·담당자·완료 시각·경과 시간만 공용 Discord 채널에 전송한다.
- 멘션 자동 해석을 비활성화하고 메모·비밀정보를 제외한다.
- 3초 타임아웃, 자동 재시도 없음.
- 실패 시 완료 응답은 성공으로 유지하되 `notification=failed` 및 화면 안내.
- 서버 중단에 따른 알림 누락 가능성은 인수인계 문서에 기록한다.

### 5.5 로그
- 요청 식별자, 작업 유형, 업무 ID, 오류 코드만 필요한 범위에서 기록한다.
- 비밀번호·세션·웹훅 URL·메모는 기록하지 않는다.

## 6. 입력 검증 규격 (서버·클라이언트 공유 Zod)

| 필드 | 규칙 |
| :-- | :-- |
| `title` | trim 후 1~100자 |
| `assigneeId` | UUID, 존재하는 사용자 (서버에서 DB 확인) |
| `dueDate` | 실제 유효한 `YYYY-MM-DD`(윤년 포함), **KST 오늘 기준** 신규·변경 시 과거 금지(기존 만료일 유지 허용) |
| `memo` | 선택, 최대 2,000자, 빈 값 `null` |
| `requestId` | UUID |
| `version` | 0 이상 정수 |
| `status` | `IN_PROGRESS` 또는 `COMPLETED` (다음 상태) |
| 로그인 `username`/`password` | 필수, 비밀번호 trim 금지, UTF-8 72바이트 초과 거부 |

