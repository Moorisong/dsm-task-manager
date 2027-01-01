# DSM 미니 업무관리 웹앱 — HTTP API 및 데이터 계약

이 문서는 프론트엔드와 백엔드가 공유하는 HTTP 엔드포인트, DTO 구조, 오류 형식, 보안 및 쓰기 처리 규격을 정의합니다. 인증은 Auth.js Credentials 기본 인터페이스(`/api/auth/*`)를 사용하며 별도 로그인 API를 중복 구현하지 않습니다. 아래 업무 API는 모두 JSON을 주고받습니다.

## 1. 엔드포인트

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

| DTO | 구성 필드 |
| :-- | :-- |
| `UserSummary` | `id`, `displayName` |
| `TaskSummary` | `id`, `title`, `assigneeId`, `assigneeName`, `dueDate`, `status`, `version` |
| `TaskDetail` | `TaskSummary` + `memo`, `startedAt`, `completedAt`, `elapsedSeconds`, `createdAt` |
| `DashboardTotals` | `total`, `pending`, `inProgress`, `completed`, `remaining` (정수 건수) |
| `AssigneeWorkload` | `assigneeId`, `assigneeName` + `DashboardTotals`와 동일 지표 |

### 응답 형식 및 필드 규칙
- **널 및 상태 값:** `memo`와 시각 필드는 값이 없으면 `null`을 반환합니다. `elapsedSeconds`는 완료 상태일 때만 정수 초로 내려주며, 그 외 상태에서는 `null`입니다. `status`는 `PENDING`, `IN_PROGRESS`, `COMPLETED` 중 하나입니다.
- **날짜·시각·알림:** 시각은 UTC ISO 8601 문자열, `dueDate`는 `YYYY-MM-DD` 형식입니다. `notification`은 완료 요청에만 `sent` 또는 `failed`로 응답하며 그 외에는 `null`입니다.
- **민감 필드 제외:** 비밀번호 해시, 내부 요청 식별자(`requestId`), 삭제 시각(`deletedAt`)은 응답에서 제외합니다.

### 목록 조회 및 정렬 규칙
- **목록 N+1 방지:** `GET /api/tasks`는 카드형 목록에서 메모와 시간 정보를 추가 상세 호출(N+1) 없이 표시하기 위해 단일 SQL `TASK_SELECT`로 `TaskDetail[]`를 반환합니다. `GET /api/tasks/:id`는 수정 모달 진입, 충돌 시 최신값 확인, 카드 단건 재조회에 사용합니다.
- **정렬 및 범위:** 대시보드 `assignees`에는 업무가 없는 사용자도 0건으로 포함합니다. 업무 목록은 마감일 오름차순 → `id` 오름차순, 담당자 목록은 `displayName` → `id` 순서로 정렬하며 페이지네이션은 제외합니다.

## 3. 오류 계약

모든 업무 API 오류는 `{code, message, fieldErrors?}` 형식으로 응답합니다. `fieldErrors`는 필드명별 오류 메시지 배열(`Record<string, string[]>`)입니다. Auth.js 자체 인증 응답은 기본 규격을 유지하고 UI에서 일반화된 오류로 변환합니다.

| HTTP | 오류 코드 | 발생 조건 |
| :-- | :-- | :-- |
| 400 | `VALIDATION_ERROR` | 잘못된 JSON·입력·UUID·날짜·담당자, 중복 쿼리 파라미터, 알 수 없는 필드 |
| 401 | `UNAUTHENTICATED` | 세션 없음 또는 만료 |
| 403 | `FORBIDDEN` | 역할·소유권·Origin 불일치 |
| 404 | `NOT_FOUND` | 존재하지 않거나 삭제된 업무 |
| 409 | `CONFLICT` | `version` 불일치, 잘못된 상태 전이, 요청 ID 재사용 충돌 |
| 429 | `RATE_LIMITED` | 로그인 요청 제한 초과 |
| 500 | `INTERNAL_ERROR` | 예측하지 못한 서버·DB 오류 |

## 4. 보안 규칙

### 보호 API 및 세션 원칙
- **보호 API 기본 원칙:** `Cache-Control: no-store` 헤더를 적용하고, 서버에서 현재 사용자와 역할을 DB로 다시 조회합니다. 정의되지 않은 입력 필드가 포함되면 `400`으로 거부합니다.
- **Origin 검증:** 변경 요청(POST·PATCH·DELETE)은 서비스 Origin을 검증해 누락·불일치 시 `403`을 반환합니다. 개발 환경의 `http` 로컬 루프백에서는 동일 포트의 `localhost`와 `127.0.0.1` 별칭을 허용하며, 운영·테스트 환경에서는 `AUTH_URL` Origin만 엄격히 허용합니다.
- **세션:** JWT 세션을 사용하며 최초 로그인부터 최대 8시간 유지됩니다. 갱신으로 연장하지 않으므로 만료 시 재로그인이 필요합니다. HTTPS 환경에서는 `Secure`·`HttpOnly`·`SameSite` 쿠키 속성을 적용합니다.
- **비밀번호:** UTF-8 기준 72바이트를 초과하는 입력을 거부하고 bcrypt 해시로 비교합니다. 계정 존재 여부는 응답에 노출하지 않습니다.

### 로그인 실패 제한
- **제한 기준:** 계정 및 IP 기준 `5회/15분`으로 제한하며, 단일 PM2 프로세스 메모리 기반으로 동작하고 만료 항목을 주기적으로 정리합니다. 계정 또는 IP 중 하나라도 5회 실패에 도달하면 제한 시작 시점부터 15분간 차단합니다.
- **동시 요청 방어:** 동시 인증 요청이 제한을 우회하지 못하도록 계정·IP 검증 슬롯을 원자적으로 예약하고 모든 종료 경로에서 해제합니다. 진행 중 슬롯이 한도에 도달하면 일시적으로 `429`를 반환하며, 실제 실패가 5회에 도달하면 15분간 차단합니다.
- **초기화 및 한계:** 로그인에 성공하면 해당 계정의 실패 기록만 초기화하고 IP 기록은 유지합니다. IP는 신뢰 가능한 Nginx가 덮어쓴 헤더만 사용하며 외부 전달값은 신뢰하지 않습니다. 프로세스 재시작 시 기록이 초기화되는 한계가 있으며 다중 프로세스 확장은 범위 밖입니다.

## 5. 쓰기 작업 및 외부 연동 세부 규격

### 5.1 등록 (멱등성)
- `requestId` 고유 제약으로 네트워크 재시도 등에 따른 중복 생성을 차단합니다.
- 같은 `requestId`로 요청이 다시 들어왔을 때, 등록 내용이 같고 `version=0`이며 삭제되지 않았다면 기존 결과를 `200`으로 반환합니다.
- 내용이 다르거나 이미 `version`이 증가했거나 삭제된 업무라면 `409`를 반환합니다. 응답 유실 후 기존 업무가 수정된 경우에도 `409`와 목록 확인 안내로 처리합니다.

### 5.2 수정·삭제·상태 변경 (원자적 갱신)
- `id`, `version`, `deletedAt=null` 조건을 함께 걸어 원자적으로 갱신합니다. 일반 사용자의 상태 변경에는 `assigneeId` 조건을, 상태 변경 전반에는 현재 상태 조건을 추가합니다.
- 갱신에 성공하면 `version`을 1 증가시키고, 조건이 맞지 않아 실패하면 재조회해 `403`·`404`·`409`를 구분합니다.
- 수정·상태 변경의 성공 DTO는 조건부 갱신과 같은 트랜잭션 안에서 확보해 커밋 이후 응답합니다. 따라서 후속 수정·삭제가 성공 응답이나 완료 알림 데이터를 훼손하지 않습니다. 등록 및 멱등 응답도 생성·판정에 사용한 행에서 구성합니다.
- 삭제는 `deletedAt`에 시각을 기록하고 기존 데이터는 유지합니다.

### 5.3 상태 전이
- `PENDING → IN_PROGRESS` 전이 시 `startedAt`을, `IN_PROGRESS → COMPLETED` 전이 시 `completedAt`을 기록합니다.
- 상태 전이 정의는 공유 `NEXT_STATUS` 하나로 유지하고 역방향 조회는 여기서 파생합니다.
- 서버 시각만 사용하며 이미 기록된 시각은 덮어쓰지 않습니다. 중복 전이 요청은 `409`로 처리하며 알림을 재전송하지 않습니다.

### 5.4 완료 알림
- DB 커밋이 끝난 뒤 업무명, 담당자, 완료 시각(KST), 소요 시간(경과 시간)만 공용 Discord 채널로 전송합니다.
- 멘션 자동 해석은 비활성화하고 메모와 비밀정보는 제외합니다.
- 타임아웃은 3초이며 자동 재시도는 하지 않습니다. 전송에 실패하더라도 완료 응답은 성공으로 유지하되 `notification=failed`를 반환해 화면에 안내합니다. 서버 중단에 따른 알림 누락 가능성은 인수인계 문서에 기록합니다.

### 5.5 로그
- 요청 식별자, 작업 유형, 업무 ID, 오류 코드만 필요한 범위에서 기록합니다.
- 비밀번호, 세션, 웹훅 URL, 메모는 로그에 남기지 않습니다.

## 6. 입력 검증 규격

공유 Zod 스키마·시간 유틸과 서버·UI 검증을 조합해 아래 규칙을 적용합니다.

| 필드 | 검증 규칙 |
| :-- | :-- |
| `title` | trim 후 1~100자 |
| `assigneeId` | UUID, 존재하는 사용자 (서버에서 DB 확인) |
| `dueDate` | `dueDateSchema`로 실제 유효한 `YYYY-MM-DD`(윤년 포함) 달력 검증. **KST 오늘 기준** 신규·변경 시 과거 금지(기존 만료일 유지 허용)는 `src/shared/time/date-only.ts` 유틸과 서비스·UI 검증 조합으로 적용 |
| `memo` | 선택, 최대 2,000자, 빈 값은 `null` |
| `requestId` | UUID |
| `version` | 0 이상 정수 |
| `status` | `IN_PROGRESS` 또는 `COMPLETED` (다음 상태) |
| 로그인 `username`/`password` | 필수, 비밀번호 trim 금지, UTF-8 72바이트 초과 거부 |
