# Task List (업무 목록·담당자 필터) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-ui-ux.md §3](../../human_docs/frontend/dsm-task-manager-ui-ux.md), [dsm-task-manager-frontend-architecture.md §3~4·§7](../../human_docs/frontend/dsm-task-manager-frontend-architecture.md))
- 경로 `/tasks`: 인증 필수, 담당자 필터는 **`assigneeId` 쿼리 파라미터**.
- 전체 업무 기본 표시, 담당자 필터 선택 시 `/tasks?assigneeId=선택ID` 이동.
- 목록 항목: 업무명, 담당자, 마감일(`YYYY-MM-DD`), 상태(색상+텍스트). 관리자에게만 등록·수정·삭제 버튼 표시.
- 업무명 선택 시 상세 모달 열기. **상태 변경은 상세 모달에서만** 처리.
- 조회 중, 빈 목록, 조회 실패 및 재시도 상태 제공.
- 정렬은 서버(마감일 → ID). 페이지네이션 없음.
- 요청 취소 또는 결과 무효화로 **오래된 응답이 최신 필터 결과를 덮어쓰지 않게** 방어.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
업무 목록·담당자 필터를 관리하고, 상세/등록/수정/삭제 모달을 **Props·Callback으로 조합**한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/(protected)/tasks/
├── page.tsx                  # Server Component: currentUser + searchParams.assigneeId 전달
├── tasks-workspace.tsx       # 'use client' 조합 컨테이너 (목록/사용자 조회, 필터, 모달 열림 상태 소유)
├── task-filter.tsx           # TaskFilter (담당자 선택 select, URL 쿼리 이동 Callback)
└── task-list.tsx             # TaskList (테이블/목록, 로딩/빈/실패+재시도, 행 클릭·수정·삭제 Callback)
```

### 🛠️ 개발 단계
1. **tasks-workspace.tsx 소유 상태:**
   - 서버 데이터: `tasks: TaskSummary[]`, `users: UserSummary[]`, `isLoading`, `error`.
   - 필터: URL `searchParams.get('assigneeId') ?? ''`를 **단일 진실 공급원**으로 사용.
   - 모달 제어: `detailTaskId: string | null`, `formState: { open: boolean; mode: 'create' | 'edit'; task: TaskDetail | null }`, `deleteTarget: { id: string; title: string; version: number } | null`.
   - 트리거 포커스 복원용 참조(`Ref`)를 모달 종료 시 활용(Radix Dialog 기본 동작과 충돌 없게 관리).
2. **비동기 조회 및 응답 역전 방어:**
   - `useEffect` 의존성 `[assigneeId]`에서 `AbortController` 생성 + `requestSeqRef` 증가.
   - `GET /api/tasks`(쿼리 `assigneeId` 있을 때만 포함), `timeout: READ_TIMEOUT_MS`, `signal`.
   - Cleanup에서 `controller.abort()`. 취소(`CanceledError`)는 오류로 표시하지 않음.
   - 응답 도착 시 `seq === requestSeqRef.current`인 경우에만 상태 갱신.
   - `users`는 마운트 시 1회 조회(`GET /api/users`, abortable). 실패 시 필터 select 오류 안내·재시도.
3. **필터 변경:** `TaskFilter`에서 선택 시 `router.replace(id ? '/tasks?assigneeId=' + encodeURIComponent(id) : '/tasks', { scroll: false })`.
   - 다른 모달이 닫혀 있으면 목록만 재조회, 무관한 UI 상태 유지.
4. **모달 연동 (Props·Callback):**
   - 등록 버튼(관리자) → `formState = { open: true, mode: 'create', task: null }`.
   - 업무명 클릭 → `detailTaskId = task.id`.
   - 수정 버튼(관리자) → 상세 조회(`GET /api/tasks/:id`) 후 `formState = { open: true, mode: 'edit', task: detail }`(실패 시 토스트, 404면 목록 갱신).
   - 삭제 버튼(관리자) → `deleteTarget = { id, title, version }`.
   - 각 모달의 성공 Callback은 `refetchTasks()`만 호출(**필터 유지**). "저장 성공 + 재조회 실패"는 구분 토스트로 안내.
5. **TaskList UI 상태:**
   - 로딩: 스켈레톤/안내 텍스트.
   - 오류: 오류 메시지 + "다시 시도" 버튼(`refetchTasks()`).
   - 빈 목록: "등록된 업무가 없습니다." (필터 적용 시 "해당 담당자의 업무가 없습니다.").
   - 각 행: 업무명 버튼(`<button>`으로 키보드 접근 가능), 담당자명, `dueDate` 문자열, `<StatusBadge status={task.status} />`, 관리자만 수정·삭제 버튼.
   - 모든 텍스트는 JSX 바인딩으로 렌더링(HTML 직접 렌더링 금지).

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지. `tasks-workspace.tsx`가 커지면 `use-task-list.ts` 훅으로 조회 로직 분리.
- **[플랫폼 락]:** Next.js App Router + React 로컬 상태 + Axios 전용. 칸반·캘린더·페이지네이션·정렬 토글·검색창·실시간 폴링 도입 금지.
- **[하드코딩 금지]:** 경로·문구·타임아웃은 상수화.
- 행 내부 수정·삭제 버튼이 상세 열기 이벤트와 중첩되지 않도록 분리(`button`을 별도 셀에 배치).

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **E02:** 전체/담당자 필터 URL 반영 및 결과 일치, 일반 사용자에게 등록·수정·삭제 버튼 미표시.
- **E05:** 느린 조회와 빠른 필터 전환(A→B) 시 늦게 도착한 A 응답이 B 목록을 덮어쓰지 않음, 모달 닫기 후 필터 유지.
- **E06:** XSS 형태 업무명이 스크립트 실행 없이 텍스트로 표시.
- **M01:** 로딩·빈 목록·조회 실패 및 재시도 버튼, PC 테이블/모바일 기본 대응, 키보드 탐색.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.

