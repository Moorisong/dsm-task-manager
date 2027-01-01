# Task Status (상태 전이·소요 시간 기록) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-backend.md §4~5](../../human_docs/backend/dsm-task-manager-backend.md), [dsm-task-manager-api.md §5.2~5.4](../../human_docs/backend/dsm-task-manager-api.md))
- `PATCH /api/tasks/:id/status` — 관리자(모든 업무) 또는 **현재 담당자**(본인 업무만). 입력 `{status, version}`. 성공 `200 {task: TaskDetail, notification}`.
- 상태는 `PENDING → IN_PROGRESS → COMPLETED` 순서로만. 역전·건너뛰기·완료 재전이 금지(409).
- `PENDING → IN_PROGRESS`: `startedAt` 기록. `IN_PROGRESS → COMPLETED`: `completedAt` 기록. **서버 시각**, 기존 시각 덮어쓰기 금지.
- 원자적 갱신 조건: `id`, `version`, `deletedAt=null`, 현재 상태, (일반 사용자) `assigneeId = 본인`. 성공 시 version + 1. 실패 시 재조회로 403/404/409 구분. 실패 시 기존 상태 유지.
- 완료 저장(커밋) 성공 후에만 알림 모듈 호출. 중복 완료는 409로 시간 기록·알림 반복 없음. 알림 실패 시에도 200 + `notification='failed'`.
- `notification`: 완료 요청만 `sent`/`failed`, 진행 시작은 `null`.
- 경과 시간 = `completedAt - startedAt`(정수 초). 실제 근로시간으로 해석하지 않음.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
상태 전이 규칙·권한·시각 기록을 동시 요청에서도 원자적으로 보장하고, 완료 커밋 이후에만 알림을 1회 호출한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/api/tasks/[id]/status/route.ts   # PATCH → withDynamicApiHandler({ access:'user', mutation:true, action:'CHANGE_TASK_STATUS' })
src/server/tasks/
├── clock.ts                             # export const clock = { now: () => new Date() } (테스트에서 교체 가능)
└── task-status.service.ts               # changeTaskStatus({ id, status, version, user, requestId? })
                                         #   : Promise<{ task: TaskDetail; notification: NotificationResult }>
(공유) src/shared/task/task-status.ts     # TASK_STATUS, NEXT_STATUS, getPreviousStatus, canTransition (api-common 소유)
(공유) src/shared/time/elapsed.ts         # computeElapsedSeconds (api-common 소유)
```

### 🛠️ 개발 단계
1. **이전 상태 도출:** 공유 `getPreviousStatus(status)`로 NEXT_STATUS에서 이전 상태를 도출한다. 요청 `status`가 허용 스키마 밖이면 400. 독립 역방향 Map 정의 금지.
2. **시각 데이터:** `now = clock.now()`. `IN_PROGRESS` → `{ startedAt: now }`, `COMPLETED` → `{ completedAt: now }`. 다른 시각 필드는 data에 넣지 않음(기존 값 보존).
3. **원자적 트랜잭션(`prisma.$transaction`):** 조건부 `tx.task.updateMany`, 실패 판정(`count === 0`), 성공 시 `TASK_SELECT` 조회 및 `toTaskDetail` 변환을 동일 트랜잭션에서 수행한다.
```ts
tx.task.updateMany({
  where: { id, version, deletedAt: null, status: getPreviousStatus(status),
           ...(user.role !== 'ADMIN' && { assigneeId: user.id }) },
  data: { status, ...timestampData, version: { increment: 1 } },
});
```
4. **실패 판정(`count === 0`) — 순서 고정(동일 트랜잭션 내):** `tx.task.findUnique({ select: { assigneeId, deletedAt } })` → 없음/삭제 → `NOT_FOUND`(404) → 일반 사용자이고 `assigneeId !== user.id` → `FORBIDDEN`(403) → 그 외(version 불일치·잘못된 전이·중복 완료) → `CONFLICT`(409).
5. **성공 후:** 동일 트랜잭션에서 `tx.task.findUnique({ select: TASK_SELECT })` 조회 및 `toTaskDetail(row)` 변환으로 갱신 시점 DTO를 확보하고 커밋한다. 커밋 후 재조회 금지. `status === 'COMPLETED'`인 경우에만 트랜잭션 외부에서 `notifyTaskCompleted({ taskId, title, assigneeName, completedAt, elapsedSeconds }, requestId !== undefined ? { requestId } : undefined)`(notification-agent) 호출 → 결과를 `notification`으로 반환. 진행 시작은 `null`.
   - 알림 함수는 예외를 던지지 않고 `'sent' | 'failed'`만 반환하는 계약.
6. **route.ts:** `params.id` UUID 검증 → `parseJsonBody(changeStatusSchema)`(strict) → 서비스 호출 → `jsonOk({ task, notification })`.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** Prisma 조건부 `updateMany` 기반 원자성. 별도 락·큐·재시도 워커 금지.
- **[하드코딩 금지]:** 전이 규칙은 공유 `NEXT_STATUS`와 파생 조회 함수로만 판단(if-else 체인 금지).
- `new Date()` 직접 호출 금지 → `clock.now()` 사용. 클라이언트가 보낸 시각·상태 외 필드는 strict 스키마로 거부.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **U02 상태 전이:** `canTransition` — PENDING→IN_PROGRESS, IN_PROGRESS→COMPLETED만 true. PENDING→COMPLETED, IN_PROGRESS→PENDING, COMPLETED→*, 동일 상태 false.
- **U03(서버 부분):** `computeElapsedSeconds` 미진행·진행중 null, 완료 정수 초(밀리초 내림), 동일 시각 0.
- **I07 상태·시간:** 고정 시각 주입 시 `startedAt`/`completedAt`이 서버 시각과 일치, 완료 `elapsedSeconds` 정확, 중복 완료·역행·건너뛰기 409이며 기존 시각·version 보존.
- **I02:** 일반 사용자 본인 업무 전이 200, 타인 업무 403(DB 무변경), 관리자 모든 업무 200.
- **I09 동시 변경·스냅샷:** 동일 version 상태 변경 동시 2건 → 1건 성공·1건 409. 재배정과 기존 담당자 상태 변경 경쟁 → 재배정 선커밋 시 기존 담당자 403, 실패 요청 무변경. 알림 전송 중 동시 수정·삭제가 발생해도 커밋 시점 DTO/알림 스냅샷을 유지하는지 검증(`tests/integration/i09-status-snapshot.test.ts`).
- **I10(연동):** 완료 커밋 이후 알림 1회 호출, 중복 완료 409 시 추가 호출 없음, 알림 실패·타임아웃이어도 200 + `failed` + DB 완료 유지.
- **I06(공유):** 삭제된 업무 상태 변경 404.
- 시각·Discord HTTP만 테스트 대역 허용, DB 제약 우회 금지. 각 테스트 상단 시나리오 ID·예상 결과 주석.

