# Task Query (업무 목록·상세 조회) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-api.md §1~2](../../human_docs/backend/dsm-task-manager-api.md))
- `GET /api/tasks` — 인증, `assigneeId` 선택 쿼리, `200 {tasks: TaskDetail[]}`.
- `GET /api/tasks/:id` — 인증, `200 {task: TaskDetail}`. 존재하지 않거나 삭제된 업무는 `404 NOT_FOUND`.
- 처리 계약: 인증 확인, **삭제 업무 제외**, 담당자 필터. 실패 시 조회 실패 안내.
- 정렬: `dueDate` 오름차순 → `id` 오름차순. 페이지네이션 제외.
- `TaskDetail` = `TaskSummary` + `memo`, `startedAt`, `completedAt`, `elapsedSeconds`(완료 시 정수 초, 그 외 null), `createdAt`. 시각 UTC ISO, `dueDate` `YYYY-MM-DD`.
- 응답 제외: `passwordHash`, `requestId`, `deletedAt`.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
두 역할 모두 사용하는 읽기 전용 업무 조회와, 다른 업무 모듈이 재사용하는 **DTO 매퍼**를 제공한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/api/tasks/route.ts          # GET (POST는 task-command 소유 — 같은 파일의 export 함수만 분리 담당)
src/app/api/tasks/[id]/route.ts     # GET (PATCH/DELETE는 task-command 소유)
src/server/tasks/
├── task.select.ts                  # TASK_SELECT (assignee.displayName 포함 공통 select 상수), TASK_LIST_ORDER_BY, UPDATABLE_TASK_FIELDS, SelectedTaskRow
├── task.mapper.ts                  # toTaskSummary(row), toTaskDetail(row)
└── task-query.service.ts           # listTasks({ assigneeId? }), getTaskDetail(id)
```

### 🛠️ 개발 단계
1. **task.select.ts:** `id, title, assigneeId, dueDate, memo, status, startedAt, completedAt, createdAt, version, assignee: { select: { displayName: true } }` — `requestId`·`deletedAt`는 select하지 않는다.
2. **task.mapper.ts:**
   - `toTaskSummary`: `assigneeName = row.assignee.displayName`, `dueDate = toDateOnlyString(row.dueDate)`.
   - `toTaskDetail`: Summary + `memo ?? null`, `startedAt?.toISOString() ?? null`, `completedAt?.toISOString() ?? null`, `elapsedSeconds = status === 'COMPLETED' ? computeElapsedSeconds(...) : null`, `createdAt: row.createdAt.toISOString()`.
- 쓰기 모듈은 `TASK_SELECT`와 순수 DTO 매퍼만 재사용한다. 수정·상태 변경 성공 결과는 쓰기 트랜잭션 내부에서 확보하며 커밋 후 일반 상세 조회에 의존하지 않는다.
3. **task-query.service.ts:**
   - `listTasks`: `where: { deletedAt: null, ...(assigneeId && { assigneeId }) }`, `orderBy: [{ dueDate: 'asc' }, { id: 'asc' }]`, `rows.map(toTaskDetail)` 반환(단일 `TASK_SELECT` 재사용으로 N+1·추가 쿼리 없음).
   - `assigneeId`가 유효 UUID이지만 존재하지 않는 사용자면 `VALIDATION_ERROR`(`fieldErrors.assigneeId`) — 기획 "잘못된 담당자 → 400" 적용(설계 결정, 변경 시 승인 필요).
   - `getTaskDetail`: `findFirst({ where: { id, deletedAt: null } })` 없으면 `AppError(NOT_FOUND)`.
4. **route.ts:** `GET /api/tasks` → `parseQuery(taskListQuerySchema)`(`withApiHandler`), `GET /api/tasks/:id` → `params.id`를 `uuidSchema`로 검증(잘못된 형식 400, `withDynamicApiHandler`). 모두 `{ access: 'user', mutation: false }`.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** Next.js Route Handler + Prisma 전용. 캐싱 계층·페이지네이션·검색 기능 추가 금지.
- **[하드코딩 금지]:** select·orderBy는 상수로 정의해 목록/상세/명령 응답에서 재사용(중복 정의 금지).
- 삭제 업무 제외 조건(`deletedAt: null`)을 모든 일반 조회에 빠짐없이 적용.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **I04 목록·상세:** 전체 조회와 담당자 필터 결과 일치, 마감일→ID 정렬(같은 마감일 다건 포함), 업무 없는 사용자 D 필터 시 빈 배열 200, 잘못된 UUID 400, 없는/삭제 업무 상세 404, 목록·상세 `TaskDetail` 필드 정확히 일치(`requestId`·`deletedAt`·해시 미포함), 미진행·진행중 `elapsedSeconds=null`, 완료 정수 초.
- **I02:** 미인증 401, 일반 사용자도 전체/담당자별 조회·상세 200.
- **I06(공유):** 삭제된 업무가 목록·상세에서 제외.
- **I13:** `assigneeId`에 SQL injection 문자열 → 400, 데이터 노출 없음.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.

