# Task Detail (업무 상세 펼침 영역·상태 변경) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-ui-ux.md §4](../../human_docs/frontend/dsm-task-manager-ui-ux.md), [dsm-task-manager-frontend-architecture.md §7.3~7.4](../../human_docs/frontend/dsm-task-manager-frontend-architecture.md))
- 표시 항목: 업무명, 담당자, 마감일(`YYYY-MM-DD`), 메모, 상태(색상+텍스트), 시간 기록.
- 시간 표시: **미진행=소요 시간 미표시, 진행중=시작 시각(KST), 완료=시작·완료 시각(KST) + 확정 경과 시간(일·시간·분, 1분 미만은 "1분 미만")**.
- 상태 변경: **관리자 또는 현재 담당자만** 다음 상태 버튼 표시(서버 최종 검증). 미진행→"진행 시작", 진행중→"완료", **완료는 버튼 없음**.
- 상세 펼침: `GET /api/tasks/:id`, **접힘·타 업무 전환 시 이전 요청 취소**. PC/모바일은 단일 상세 상태를 공유한다.
- 상태 변경: `PATCH /api/tasks/:id/status` (`{status, version}`). 성공 시 상세 갱신 및 목록 `silent` 갱신으로 펼침 상태 유지.
- 완료 알림 실패(`notification='failed'`): 완료 상태는 유지하고 알림 실패만 별도 안내.
- 404: 삭제·존재하지 않음 안내 + 목록 갱신 및 자동 접힘. 409/403/불확실 오류: `isStale`/`needsRefresh`로 상태 변경 버튼 비활성화 및 최신 조회 유도.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
업무 상세 조회·상태 전이 로직을 `useTaskDetail` 훅으로 캡슐화하고, `TaskDetailPanel`은 순수 표현 컴포넌트로 분리해 PC·모바일에서 단일 상태를 공유한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/(protected)/tasks/
├── use-task-detail.ts          # 'use client' 상세 조회·상태 변경·응답 오염 차단 훅
└── task-detail-panel.tsx       # 'use client' 순수 표현 컴포넌트 (PC/모바일 공통 렌더)
```

### 🛠️ 개발 단계
1. **훅 인터페이스 (`useTaskDetail`):** `{ expandedTaskId: string | null; onTaskChanged: () => Promise<void> | void; onTaskMissing: (missingTaskId: string) => Promise<void> | void }` → `{ detail, isLoading, loadError, isStale, needsRefresh, actionError, isUpdating, reloadDetail, syncEditedTask, handleStatusChange }`.
2. **상세 조회 및 응답 오염 차단 (`loadDetail`, `useEffect` on `expandedTaskId`):**
   - `expandedTaskId === null`이면 상태 초기화 및 종료.
   - `AbortController` + `loadSeqRef` + `activeTaskIdRef`로 타 업무 전환 시 이전 요청을 `abort()`하고 늦은 응답을 무시한다.
   - 반환 시 `isForActive = expandedTaskId !== null && state.taskId === expandedTaskId`를 검사해 타 업무 데이터가 표시되지 않게 차단한다.
   - `404` → 토스트("삭제되었거나 존재하지 않는 업무입니다.") → `onTaskMissing(targetId)`(자동 접힘 + `silent` 갱신).
   - `401` → 재로그인 안내. 이미 `detail`이 있는 상태의 재조회 실패는 `isStale: true, needsRefresh: true`로 전환해 경고 배너 표시 및 변경 버튼 비활성화.
3. **수정 결과 동기화 (`syncEditedTask`):** 현재 펼친 업무와 동일 ID의 수정 저장 응답이 도착하면 진행 중인 조회를 취소하고 `detail`을 즉시 동기화(`isStale`/`needsRefresh` 해제).
4. **상태 변경 요청 (`handleStatusChange`):**
   - `updatingTaskIdsRef`에 대상 ID가 있거나 `isLoading`/`isStale`/`needsRefresh`이면 즉시 return(연속 클릭·불확실 변경 차단).
   - `PATCH /api/tasks/${targetId}/status`, `{ status: nextStatus, version: targetTask.version }`, `timeout: WRITE_TIMEOUT_MS`.
   - 성공: 현재 활성 업무가 동일할 때만 `detail` 갱신. `notification === 'failed'`면 경고 토스트, 아니면 성공 토스트. `await onTaskChanged()`로 목록 `silent` 갱신(실패 시 별도 토스트).
   - 실패:
     - `404` → 안내 + `onTaskMissing(targetId)`.
     - 타 업무로 이미 전환된 경우(`activeTaskIdRef !== targetId`) → 패널 상태를 오염시키지 않고 오류 토스트만 표시.
     - `409`/`403` → `actionError`, `isStale: true, needsRefresh: true` 설정 후 `reloadDetail({ keepActionError: true })` (자동 재전송 금지).
     - `401`/500/네트워크/타임아웃(응답 유실) → `isStale: true, needsRefresh: true`, **자동 재전송 금지**, "최신 내용 다시 조회" 버튼으로 수동 복구.
5. **표현 (`TaskDetailPanel`):**
   - Props로 상태·콜백만 받는 순수 표현 컴포넌트(`role="region"`, `aria-label="{title} 상세 정보"`).
   - `canChange && nextStatus`일 때만 버튼 표시. `disabled={isUpdating || isLoading || needsRefresh || isStale}`.
   - 메모는 `whitespace-pre-wrap` 텍스트(HTML 미렌더링), 빈 값이면 `"-"`. 시각은 `formatKstDateTime`, 경과 시간은 `formatElapsed`.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** React 로컬 상태 + Axios 전용. 낙관적 업데이트 금지(서버 응답을 진실로 삼음).
- **[하드코딩 금지]:** 전이 가능 상태·버튼 라벨은 `NEXT_STATUS`·`STATUS_ACTION_LABEL` Map 사용.
- 댓글·첨부·이력·알림 설정 UI 추가 금지.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **E02:** 본인 업무 펼침 상세 진행 시작→완료→펼침 유지·시작/완료 시각 및 경과 시간 표시, 완료 후 버튼 사라짐. 타인 업무에 상태 변경 버튼 미표시.
- **E04:** 상태 변경 응답 유실 후 재조회 실패 시 경고·비활성 유지 및 재조회 성공 후 복구(`e04-uncertainty.spec.ts`).
- **E05:** 빠른 업무 펼침 전환(A→B)·A PATCH 지연 중 B 펼침 시 B 상세 미오염, 모바일 단일 GET 요청(`e05-mobile-a11y.spec.ts`).
- **E06:** XSS 형태 메모 텍스트 표시, 401 시 패널 안내·상단 배너 동시 가시.
- **M01:** `aria-expanded`·Enter/Space 토글, KST 시각/경과 시간 표시.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.

