# Task Detail (업무 상세 모달·상태 변경) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-ui-ux.md §4](../../human_docs/frontend/dsm-task-manager-ui-ux.md), [dsm-task-manager-frontend-architecture.md §7.3~7.4](../../human_docs/frontend/dsm-task-manager-frontend-architecture.md))
- 표시 항목: 업무명, 담당자, 마감일(`YYYY-MM-DD`), 메모, 상태(색상+텍스트), 시간 기록.
- 시간 표시: **미진행=소요 시간 미표시, 진행중=시작 시각(KST), 완료=시작·완료 시각(KST) + 확정 경과 시간(일·시간·분, 1분 미만은 "1분 미만")**.
- 상태 변경: **관리자 또는 현재 담당자만** 다음 상태 버튼 표시(서버 최종 검증). 미진행→"진행 시작", 진행중→"완료", **완료는 버튼 없음**.
- 모달 열기: `GET /api/tasks/:id`, **닫으면 요청 취소**.
- 상태 변경: `PATCH /api/tasks/:id/status` (`{status, version}`). 성공 시 상세 및 목록 갱신.
- 완료 알림 실패(`notification='failed'`): 완료 상태는 유지하고 알림 실패만 별도 안내.
- 404: 삭제·존재하지 않음 안내 + 목록 갱신. 409: 최신 데이터 재조회 안내.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
업무 상세 조회와 인접 상태 전이를 독립 모달로 캡슐화하고, 닫힘 시 비동기 요청을 안전하게 취소한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/(protected)/tasks/
└── task-detail-dialog.tsx      # 'use client' TaskDetailDialog (상세 결과·로딩·변경 요청 상태 소유)
```

### 🛠️ 개발 단계
1. **Props:** `{ taskId: string | null; currentUser: { id: string; role: 'ADMIN' | 'USER' }; onClose: () => void; onTaskChanged: () => Promise<void> | void; onTaskMissing: () => Promise<void> | void }`.
2. **상세 조회 (`useEffect` on `taskId`):**
   - `taskId === null`이면 상태 초기화 및 종료.
   - `AbortController`로 `GET /api/tasks/${taskId}`, `timeout: READ_TIMEOUT_MS`, `signal`.
   - 언마운트/닫기/`taskId` 변경 시 `abort()`. 취소 에러는 무시.
   - `404` → 토스트("삭제되었거나 존재하지 않는 업무입니다.") → `onTaskMissing()` → `onClose()`.
   - `401` → 재로그인 안내. 기타 오류 → 모달 내 오류 + "다시 시도".
3. **상태 변경 버튼 노출 조건:**
   - `canChange = currentUser.role === 'ADMIN' || detail.assigneeId === currentUser.id`.
   - `nextStatus = getNextStatus(detail.status)` (`src/shared/task/task-status.ts`).
   - `canChange && nextStatus`일 때만 버튼 표시. 라벨 Map: `IN_PROGRESS → '진행 시작'`, `COMPLETED → '완료'`.
4. **상태 변경 요청 (`handleStatusChange`):**
   - `isUpdating`이면 즉시 return(연속 클릭 차단).
   - `PATCH /api/tasks/${detail.id}/status`, `{ status: nextStatus, version: detail.version }`, `timeout: WRITE_TIMEOUT_MS`.
   - 성공: `setDetail(res.data.task)`. `notification === 'failed'`면 경고 토스트("업무는 완료되었으나 Discord 알림 전송에 실패했습니다."), 아니면 성공 토스트. `await onTaskChanged()`로 목록 갱신(재조회 실패 시 별도 안내).
   - 실패:
     - `404` → 안내 + `onTaskMissing()` + 닫기.
     - `409` → "다른 사용자가 먼저 변경했습니다. 최신 내용을 다시 불러옵니다." + 상세 재조회(자동 재전송 금지).
     - `403` → 권한 변경(재배정 등) 안내 + 상세 재조회.
     - `500`/네트워크/타임아웃(응답 유실) → **자동 재전송 금지**, "상태 확인을 위해 최신 내용을 다시 조회해 주세요." + 수동 재조회 버튼.
5. **표시:** 메모는 `whitespace-pre-wrap` 텍스트(줄바꿈 보존, HTML 미렌더링), 빈 값이면 `"-"`. 시각은 `formatKstDateTime`, 경과 시간은 `formatElapsed`.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** React 로컬 상태 + Axios + Radix Dialog 전용. 낙관적 업데이트 금지(서버 응답을 진실로 삼음).
- **[하드코딩 금지]:** 전이 가능 상태·버튼 라벨은 `NEXT_STATUS`·상수 Map 사용.
- 댓글·첨부·이력·알림 설정 UI 추가 금지.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **E02:** 본인 업무 진행 시작→완료→시작/완료 시각 및 경과 시간 표시, 완료 후 버튼 사라짐. 타인 업무에 상태 변경 버튼 미표시.
- **E04:** 상태 변경 409/통신 오류 시 자동 재전송 없이 최신 상태 재조회 안내.
- **E05:** 상세 열자마자 닫으면 요청 취소되고 닫힌 뒤 오류/토스트 없음. 상태 변경 버튼 연속 클릭 차단.
- **E06:** XSS 형태 메모가 텍스트로만 표시.
- **M01:** Esc 닫기·포커스 복원·스크롤 복원, KST 시각/경과 시간 표시.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.

