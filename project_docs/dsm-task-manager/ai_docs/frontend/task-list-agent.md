# Task List (업무 목록·담당자 필터) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-ui-ux.md §3](../../human_docs/frontend/dsm-task-manager-ui-ux.md), [dsm-task-manager-frontend-architecture.md §3~4·§7](../../human_docs/frontend/dsm-task-manager-frontend-architecture.md))
- 경로 `/tasks`: 인증 필수, 담당자 필터는 **`assigneeId`**, 상태 필터는 **`status`** 쿼리 파라미터.
- 전체 업무 기본 표시, 담당자 필터 선택 시 `/tasks?assigneeId=선택ID` 이동.
- `GET /api/tasks`가 `TaskDetail[]`를 반환하므로 개별 상세 API N+1 호출 없이 카드에 모든 정보를 즉시 노출.
- 조회 중(카드형 스켈레톤), 빈 목록, 조회 실패 및 재시도 상태 제공.
- 서버 정렬(마감일 → ID) 유지, 화면 기본 마감일 임박순·등록일 최신순 선택. 페이지네이션 없음.
- 요청 취소 또는 결과 무효화로 **오래된 응답이 최신 필터 결과를 덮어쓰지 않게** 방어.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
업무 목록(`TaskDetail[]`)·담당자 필터·모달 제어 상태를 관리하고, `TaskCard`·`useTaskCardActions`·등록/수정/삭제 모달을 **Props·Callback으로 조합**한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/(protected)/tasks/
├── page.tsx                  # Server Component: 미인증 시 /login?reason=session-expired 리다이렉트, metadata 설정, <Suspense>로 TasksWorkspace 래핑 및 currentUser·initialAssigneeId 전달
├── tasks-workspace.tsx       # 'use client' 조합 컨테이너 (필터·목록·모달·카드 액션 조합)
├── task-route.constants.ts   # 라우트 공유 상수·헬퍼(ASSIGNEE_QUERY_KEY, STATUS_QUERY_KEY, TaskStatusFilterValue, parseTaskStatusFilter, buildTasksHref, TASKS_API_PATH, USERS_API_PATH) 및 상세 API 경로 빌더
├── use-task-list.ts          # TaskDetail[]/사용자 비동기 조회 훅 (silent 갱신·replaceTask/removeTask)
├── use-task-dialogs.ts       # 등록·수정(최신 단건 사전 조회·취소/순번 방어)·삭제 모달 열림 상태 및 포커스 복원 훅
├── task-detail-guard.ts      # isRecord, isTaskStatus, isTaskDetail, extractTaskDetail(s) 공용 가드
├── task-filter.tsx           # TaskFilter (담당자 선택 select, URL 쿼리 이동 Callback)
├── task-status-filter.tsx    # TaskStatusFilter (상태별 카운트 칩 필터)
├── task-sort.ts              # 마감일 임박순(미완료 우선, dueDate asc → createdAt desc → id asc) 및 등록일 최신순 정렬 순수 함수
├── task-sort-select.tsx       # 정렬 선택 컨트롤
└── task-list.tsx             # TaskList (PC 2열 / 모바일 1열 반응형 카드 그리드 + 로딩/오류/빈 상태)
```

### 🛠️ 개발 단계
1. **tasks-workspace.tsx 및 use-task-dialogs.ts 소유 상태:**
   - 조회 훅: `useTaskList(assigneeId)` → `{ tasks: TaskDetail[], users, isLoading, error, isUsersLoading, usersError, refetchTasks, refetchUsers, replaceTask, removeTask }`.
   - 필터: URL `searchParams.get('assigneeId') ?? initialAssigneeId ?? ''`를 **단일 진실 공급원**으로 사용하며, URL `status`를 검증한 상태 필터와 로컬 정렬 선택(`sortOrder`), `sortTasks`로 표시 목록을 계산한다.
   - 카드 상태 변경·복구 훅: `useTaskCardActions({ onTaskUpdated: replaceTask, onAfterTaskMutated: handleSilentRefresh, onTaskMissing: handleTaskMissing })`.
   - 모달·포커스 훅(`useTaskDialogs`): `formState: { open, mode, task: TaskDetail | null }`, `deleteTarget: { id, title, version } | null`, 모달 열기 전 트리거 포커스 캡처 및 닫기 후 복원, 수정 진입 시 최신 단건 조회(`AbortController` + 순번 방어).
   - 목록 갱신 후 존재하지 않는 카드 ID의 stale/error 상태는 `pruneCardStates`로 정리한다.
   - `TasksWorkspace`가 상태 필터·정렬 선택 바 바로 아래에 `모든 시간은 한국시간(KST) 기준으로 표시됩니다.` 안내를 1회 렌더링한다.
2. **비동기 조회 및 `silent` 갱신 (`use-task-list.ts`):**
   - `AbortController` + `taskRequestSeqRef`로 취소 및 응답 역전 방어.
   - `refetchTasks({ silent: true })`: `isLoading`/`error`를 초기화하지 않고 목록을 갱신해 스크롤을 유지. 실패 시 `false` 반환 → 호출부가 경고 토스트로 구분 안내.
   - `users`는 마운트 시 1회 조회(`GET /api/users`, abortable).
3. **필터 변경:** `TaskFilter`에서 선택 시 `router.replace(buildTasksHref(id, statusFilter), { scroll: false })`. 상태 필터는 `history.replaceState`로 URL을 갱신하고 담당자 필터를 보존한다.
4. **모달 연동:**
   - 등록 버튼(관리자) → `formState = { open: true, mode: 'create', task: null }`.
   - 수정 버튼(관리자) → `GET /api/tasks/:id` → `extractTaskDetail` 검증 후 `formState = { open: true, mode: 'edit', task: fetched }` (404면 토스트 + `handleTaskMissing`).
   - 삭제 버튼(관리자) → `deleteTarget = { id, title, version }`.
5. **TaskList UI 상태:**
   - `grid-cols-1 items-start gap-3 lg:grid-cols-2 lg:items-stretch` 단일 반응형 그리드(PC는 같은 행의 두 카드끼리만 높이를 맞추고, 모바일은 각 카드 콘텐츠 높이로 자동 조절)로 PC·모바일 통합 (별도 테이블/모바일 컴포넌트 없음).
   - 로딩: 카드형 스켈레톤 4개. 오류: 오류 메시지 + "다시 시도". 빈 목록: `assigneeId` 또는 `statusFilter !== 'ALL'`이면 `EMPTY_FILTERED_LIST`, 필터 미적용 시 `EMPTY_LIST` 표시.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** Next.js App Router + React 로컬 상태 + Axios 전용. 칸반·캘린더·페이지네이션·검색창·실시간 폴링 재도입 금지(메모 펼치기·접기만 허용).
- **[N+1 금지]:** 목록 진입 시 업무별 `GET /api/tasks/:id` 자동 호출 금지.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **U06:** 정렬 기본·선택·동률 및 완료 업무 분리, 상태 필터 URL 파싱.
- **E02(공유):** 일반 사용자 전체/담당자 필터 조회 및 본인·타인 업무 노출 분기(`e02-user-flow.spec.ts`).
- **E05:** 정렬 선택과 메모 펼침·접기 동작, 느린 조회와 빠른 필터 전환 경쟁 방어, 대시보드 이동 후 필터 유지, 목록 진입 시 `GET /api/tasks/:id` 0회(`e05-async-isolation.spec.ts`, `e05-mobile-a11y.spec.ts`).
- **E06:** XSS 형태 업무명이 스크립트 실행 없이 텍스트로 표시.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.
