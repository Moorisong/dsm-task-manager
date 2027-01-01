# Task Command (업무 등록·수정·재배정·삭제) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-backend.md §4~5](../../human_docs/backend/dsm-task-manager-backend.md), [dsm-task-manager-api.md §5](../../human_docs/backend/dsm-task-manager-api.md))
| Method / URL | 권한 | 입력 | 성공 |
| :-- | :-- | :-- | :-- |
| `POST /api/tasks` | 관리자 | `title, assigneeId, dueDate, memo, requestId` | `201 {task}`, 동일 요청 재확인 `200` |
| `PATCH /api/tasks/:id` | 관리자 | `title, assigneeId, dueDate, memo, version` | `200 {task}` |
| `DELETE /api/tasks/:id` | 관리자 | `version` (JSON body) | `204` 본문 없음 |

- 등록: 업무명·담당자·마감일 필수, 메모 선택, **`PENDING`·`version 0`·시각 null**로 저장. 입력·담당자 검증 실패 시 저장하지 않음.
- 수정·재배정: 모든 상태에서 허용, **허용 필드만 변경**(상태·시간 기록 보존). 담당자 변경 시 이전 담당자의 상태 변경 권한 즉시 해제(현재 `assigneeId` 기준 판단으로 자동 달성).
- 삭제: 논리 삭제(`deletedAt`), 원본 데이터 유지, 이후 수정·상태 변경 차단(404). 복구 UI 없음.
- 원자적 갱신: `id`, `version`, `deletedAt=null` 조건, 성공 시 `version + 1`, 실패 시 재조회로 404/409 구분.
- 등록 멱등성: `requestId` UNIQUE. 동일 `requestId` + 동일 내용 + `version=0` + 미삭제 → 기존 결과 `200`. 다른 내용·version 증가·삭제 → `409`.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
관리자 전용 쓰기 작업을 중복 생성·동시 수정 충돌·부분 저장 없이 원자적으로 처리한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/api/tasks/route.ts            # POST (withApiHandler access:'admin', mutation:true, action:'CREATE_TASK')
src/app/api/tasks/[id]/route.ts       # PATCH(action:'UPDATE_TASK'), DELETE(action:'DELETE_TASK') — withDynamicApiHandler 사용
src/server/tasks/
├── task-create.service.ts            # createTask(input): Promise<{ task: TaskDetail; created: boolean }>
├── task-update.service.ts            # updateTask(id, input), deleteTask(id, version)
└── task-conflict.ts                  # resolveFailedUpdate(id, tx?), createAssigneeNotFoundError(), isPrismaKnownRequestErrorWithCode() — 재조회 후 NOT_FOUND/CONFLICT 판정 및 공통 오류 헬퍼
```

### 🛠️ 개발 단계
1. **공통 담당자 검증:** `userExists(assigneeId)`(user-agent) false → `VALIDATION_ERROR` `fieldErrors.assigneeId`. 경쟁으로 FK 위반(Prisma `P2003`) 발생 시에도 동일 400으로 매핑.
2. **createTask:**
   1) 정규화: `title` trim, `memo` 빈 값 → `null`.
   2) `userExists(assigneeId)` 검증 실패 시 400 `VALIDATION_ERROR`(`fieldErrors.assigneeId`).
   3) `findUnique({ where: { requestId } })` 존재 시 → `isSameCreateRequest(existing, normalized) && version === 0 && deletedAt === null`이면 `{ created: false }`(200), 아니면 `CONFLICT`.
   4) 신규 등록 직전 **KST 오늘 기준 마감일 검증**(`isDueDateAllowedForCreate(dueDate, getTodayKstDateOnly(clock.now()))`) 실패 시 400 `VALIDATION_ERROR` (`fieldErrors.dueDate`).
   5) `prisma.task.create({ data: { ..., status: 'PENDING', startedAt: null, completedAt: null, version: 0 }, select: TASK_SELECT })` → 생성 행을 `toTaskDetail`로 변환해 `{ created: true }`(201). 멱등 재확인도 판정에 사용한 동일 조회 행에서 DTO를 구성한다(별도 재조회 금지). 동시 요청으로 `P2003` 발생 시 400 담당자 오류, `P2002`(requestId) 발생 시 3)의 판정을 다시 수행해 동일 요청이면 200, 아니면 409. 최종적으로 업무는 1개만 존재.
   - `isSameCreateRequest`: `title`, `assigneeId`, `dueDate` 문자열, `memo`(null 정규화) 모두 일치. 수정 후 원래 내용으로 복원되어도 `version > 0`이므로 409.
3. **updateTask:** 담당자 검증 → 동일 Prisma 트랜잭션 내에서 현재 행(`dueDate`, `version`, `deletedAt`) 확인 → 404/409 판정 → **KST 오늘 기준 마감일 검증**(`isDueDateAllowedForUpdate`: 기존 날짜 유지 또는 오늘/미래만 허용, 위반 시 400) → `updateMany({ where: { id, version, deletedAt: null }, data: { title, assigneeId, dueDate, memo, version: { increment: 1 } } })`. `count === 0` → `resolveFailedUpdate`. 성공 행 `TASK_SELECT` 조회 및 `toTaskDetail` 변환. **status·startedAt·completedAt·deletedAt·requestId는 data에 절대 포함하지 않음.**
4. **deleteTask:** `updateMany({ where: { id, version, deletedAt: null }, data: { deletedAt: now(), version: { increment: 1 } } })`. `count === 0` → `resolveFailedUpdate`. 성공 → `noContent()`(204).
5. **resolveFailedUpdate:** `findUnique({ where: { id }, select: { deletedAt } })` 없음 또는 `deletedAt != null` → `NOT_FOUND`, 그 외 → `CONFLICT`("최신 데이터를 확인해 주세요.").
6. **route.ts:** `POST /api/tasks`는 `parseJsonBody(createTaskSchema)` → `201/200 { task }`, `PATCH /api/tasks/:id`는 `params.id` UUID 검증 + `parseJsonBody(updateTaskSchema)` → `200 { task }`, `DELETE /api/tasks/:id`는 `params.id` UUID 검증 + `parseJsonBody(deleteTaskSchema)` → `204 noContent()`. 409·500 로그는 `{requestId, action, taskId?, code}`만 기록(`POST` 409는 `taskId` 없음).
7. 시각은 주입 가능한 `clock.now()`(task-status와 동일 모듈 `src/server/tasks/clock.ts`) 사용 → 테스트에서 시각 제어.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지(create/update 파일 분리 유지).
- **[플랫폼 락]:** Prisma 조건부 `updateMany` + UNIQUE 제약으로 동시성 처리. 애플리케이션 락·큐·Redis 도입 금지.
- **[하드코딩 금지]:** 오류 메시지·코드는 공유 상수 사용. 허용 수정 필드는 상수 배열(`UPDATABLE_TASK_FIELDS`)로 정의.
- 읽기 후 쓰기(read-then-write) 방식의 version 비교 금지 — 반드시 WHERE 조건 원자적 갱신.
- 변경 이력 저장·재배정 알림 구현 금지(기획 제외).

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **I03 등록:** 필수 입력·실제 담당자 → 201, DB에 `PENDING`·`version 0`·`startedAt/completedAt null`, 메모 빈 값 null. 잘못된 입력/없는 담당자/추가 필드(`status`, `version` 등)/**KST 기준 과거 마감일** → 400 및 **DB 행 수 무변경**.
- **I05 수정·재배정:** PENDING/IN_PROGRESS/COMPLETED 각 상태에서 관리자 수정 200, 상태·시각 보존, `version + 1`, 재배정 직후 이전 담당자 상태 변경 403·새 담당자 허용. **마감일 정책(`i05-due-date-policy.test.ts`):** 과거 변경 400, 만료 업무 기존 날짜 유지·오늘/미래 변경·상태 변경 200.
- **I06 삭제:** 모든 상태에서 204, `deletedAt` 기록·원본 컬럼 보존, 목록·상세·집계 제외, 이후 PATCH/DELETE/상태 변경 404.
- **I08 중복 등록:** 동일 `requestId` 동시 N건 → 업무 1개, 나머지 200 동일 업무. 동일 내용 재확인 200. 다른 내용 409. 삭제 후 재요청 409. 수정 후(원래 내용 복원 포함) 재요청 409.
- **I09 동시 변경:** 동일 version으로 수정/삭제 경쟁 시 하나만 성공, 나머지 409(삭제가 먼저면 404), 실패 요청 무변경.
- **I02:** 일반 사용자 POST/PATCH/DELETE 403 및 DB 무변경.
- 가짜 구현 금지, 각 테스트 상단 시나리오 ID·예상 결과 주석.

