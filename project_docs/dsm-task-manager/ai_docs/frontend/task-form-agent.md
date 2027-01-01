# Task Form (업무 등록·수정·재배정 모달) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-ui-ux.md §5·§9.1](../../human_docs/frontend/dsm-task-manager-ui-ux.md), [dsm-task-manager-frontend-architecture.md §7.2~7.4](../../human_docs/frontend/dsm-task-manager-frontend-architecture.md))
- 관리자 전용. 업무명·담당자·마감일 필수, 메모 선택(최대 2,000자, 빈 값 null).
- 등록·수정 폼 **재사용**. 등록=초기 빈 값, 수정=상세 응답의 값과 `version`으로 초기화. 상태·시각·삭제 여부는 변경하지 않음.
- 등록: `POST /api/tasks`, **동일 제출 재시도 시 `requestId` 유지**.
- 수정: `PATCH /api/tasks/:id`, 현재 `version` 포함.
- 입력 검증 실패·통신 오류 시 **입력값 보존**.
- **담당자 변경 확정 정책:** 수정 화면에서 담당자를 바꾸면 이전·신규 담당자를 안내하고, 저장 성공 후 변경 전·후 토스트 표시.
- **409 수정 충돌:** 최신 내용과 사용자 입력을 확인한 뒤 명시적으로 재제출하며 **자동 덮어쓰기 금지**.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
단일 폼으로 등록과 수정/재배정을 안전하게 처리하고, 중복 생성·충돌·입력 소실을 방어한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/(protected)/tasks/
├── task-form-dialog.tsx        # 'use client' TaskFormDialog (모달 레이아웃 및 하위 섹션 조합)
├── use-task-form.ts            # 'use client' 폼 입력·제출 잠금·requestId·409 최신 조회(fetchLatest) 상태 훅
├── task-form-helpers.ts        # 폼 값·제출 상태 타입, 초기값 상수, Zod 이슈 매핑, 검증(validateTaskForm)·전송(submitTaskRequest)
├── task-form-fields.tsx        # 업무명·담당자(공용 Select)·마감일(min/만료 안내)·메모 입력 필드, 실시간 글자 수(`{len} / 100자`, `{len} / 2000자`) 및 재배정 안내 UI
└── task-conflict-panel.tsx     # 409 시 최신 서버 내용 vs 현재 입력 비교·"최신 버전 기준으로 다시 제출 준비" 버튼
```

### 🛠️ 개발 단계
1. **Props:** `{ open: boolean; mode: 'create' | 'edit'; initialTask: TaskDetail | null; users: UserSummary[]; onClose: () => void; onSaved: (saved: TaskDetail, reassigned?: { from: string; to: string }) => Promise<void> | void; onTaskMissing?: () => Promise<void> | void }`.
2. **소유 상태 (`useTaskForm`):** `form: TaskFormValues`(`title`, `assigneeId`, `dueDate`, `memo`, `version`), `ui: TaskFormSubmitState`(`fieldErrors`, `submitError`, `isSubmitting`, `isCheckingLatest`, `conflictLatest`, `pendingRetryCheck`, `requiresLatestCheck`, `readyNotice`), `requestIdRef`(create용 `crypto.randomUUID()`), `latestAbortRef`.
   - `open`이 true로 바뀔 때만 초기화(`mode === 'create'` → 빈 값 + 새 `requestId`; `mode === 'edit'` → `initialTask` 값 + `version`). **무관한 부모 리렌더링으로 입력값 초기화 금지.**
   - `setField`에서 이미 필드 오류가 있는 필드를 수정하면 `validateTaskForm`을 즉시 재실행해 해당 필드 오류와 `API_ERROR_MESSAGES.VALIDATION` 배너를 실시간 해제함.
3. **담당자 변경 미리보기:** `TaskFormFields`에서 `mode === 'edit' && initialTask !== null && form.assigneeId.length > 0 && form.assigneeId !== initialTask.assigneeId`이면 안내 문구 표시: `"담당자가 변경됩니다: {이전 이름} → {신규 이름}"`.
4. **제출 흐름 (`handleSubmit`):**
   1) `submittingRef.current || isSubmitting || isCheckingLatest || (mode === 'edit' && (!initialTask || requiresLatestCheck))`이면 return.
   2) `validateTaskForm`으로 공유 스키마(`createTaskSchema` / `updateTaskSchema`) + **KST 오늘 기준 마감일 정책**(`isDueDateAllowedForCreate` / `isDueDateAllowedForUpdate`) 검증. 실패 시 `fieldErrors` 표시, 입력값 보존. (등록·미만료 수정 `min={todayKst}`, 이미 만료된 업무 수정은 기존 날짜 유지 허용 안내 표시)
   3) 요청 전송 (`timeout: WRITE_TIMEOUT_MS`):
      - create: `POST /api/tasks` `{ title, assigneeId, dueDate, memo, requestId: requestIdRef.current }`.
      - edit: `PATCH /api/tasks/${initialTask.id}` `{ title, assigneeId, dueDate, memo, version }`.
   4) **성공(201/200):**
      - 재배정 여부 확인(`mode === 'edit' && saved.assigneeId !== initialTask.assigneeId`).
      - 토스트: 재배정 시 `"담당자가 {이전}에서 {신규}(으)로 변경되었습니다."`, 아니면 기본 등록/수정 완료 토스트.
      - `await onSaved(saved, reassigned)` → `onClose()`.
   5) **실패 (모든 경우 입력값 보존):**
      - `400` → `fieldErrors` 매핑 표시.
      - `401` → 재로그인 안내.
      - `403` → 서버 메시지 우선 표시(`parsed.message || AUTH_ERROR_MESSAGES.FORBIDDEN`). `mode === 'edit'`이면 `requiresLatestCheck: true, pendingRetryCheck: true`로 재저장 차단.
      - `404` → 삭제·존재하지 않음 안내 토스트 + `onTaskMissing?.()` 호출 + 닫기.
      - `409` (edit) → `requiresLatestCheck: true` 설정 후 `fetchLatest(initialTask.id)`로 최신 내용 조회 → **`TaskConflictPanel`에 최신 내용과 내 입력을 나란히 표시**. `fetchLatest` 실패 시에도 `requiresLatestCheck: true, pendingRetryCheck: true` 유지(404면 토스트 + `onTaskMissing?.()` + 닫기, 403은 서버 메시지 우선 표시). 사용자가 "최신 버전 기준으로 다시 제출 준비"를 **명시적으로 클릭**할 때만 `version = conflictLatest.version` 갱신 및 `requiresLatestCheck` 해제 및 초록 안내 배너(`readyNotice`) 표시(자동 덮어쓰기·자동 재전송 금지).
      - `409` (create) → "요청 식별자 충돌이 발생했습니다. 목록을 확인한 뒤 필요하면 새로 등록해 주세요."
      - `500`/네트워크/타임아웃(응답 유실) → edit는 `requiresLatestCheck: true, pendingRetryCheck: true`로 재저장 차단 및 "최신 상태 확인" 버튼 제공; create는 `requestId`를 유지한 채 수동 재시도 허용(서버 멱등성 보장).
5. **닫기 확인:** 제출 중 닫기 차단 또는 취소 시 안전하게 종료(진행 중 `fetchLatest` abort).

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지 (`task-form-helpers.ts`, `task-form-fields.tsx`, `task-conflict-panel.tsx` 분리 유지).
- **[플랫폼 락]:** React 로컬 상태 + Zod + Axios. Formik·React Hook Form 등 추가 폼 라이브러리 불필요 시 미도입(도입 시 근거 확보).
- **[하드코딩 금지]:** 길이 제한(`TITLE_MAX_LENGTH`, `MEMO_MAX_LENGTH`)은 공유 상수 사용.
- 상태·시각·삭제 여부 입력 필드를 폼에 두지 않는다.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **U01:** 공유 스키마 경계 검증(api-common과 중복 없이 폼 측 오류 매핑 동작은 E04에서 검증).
- **E01:** 관리자 등록→수정(기존 값 표시)→재배정 안내·변경 전/후 토스트→영속성.
- **E04:** 입력 오류·과거 마감일 등록·변경 차단 및 만료 업무 기존 날짜 유지 수정·서버 오류·응답 유실 시 입력 보존. create 수동 재시도 시 동일 `requestId` 유지로 중복 생성 없음. edit 409 충돌 및 최신 조회 실패 시 `requiresLatestCheck`로 저장 비활성 유지, 최신 확인 후 명시적 재제출(`e04-uncertainty.spec.ts`).
- **E05:** 저장 버튼 연속 클릭 차단.
- **M01:** 모달 키보드 탐색·포커스 복원, 재배정 안내 가독성.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.

