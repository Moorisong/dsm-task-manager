# Task Delete (삭제 확인 팝업) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-ui-ux.md §6](../../human_docs/frontend/dsm-task-manager-ui-ux.md), [dsm-task-manager-frontend-architecture.md §7.3~7.4](../../human_docs/frontend/dsm-task-manager-frontend-architecture.md))
- 관리자 전용. 삭제 대상 **업무명**과 취소·삭제 버튼을 표시한다.
- 요청: `DELETE /api/tasks/:id` with JSON body `{ version }`.
- 성공(204) 후 관련 목록(및 대시보드 진입 시 집계)을 갱신한다.
- 논리 삭제이며 별도 복구 UI 없음.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
관리자의 실수 삭제를 확인 팝업으로 방지하고, 동시 변경 충돌(409)·이미 삭제(404)를 명확히 안내한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/(protected)/tasks/
└── delete-task-dialog.tsx      # 'use client' DeleteTaskDialog (삭제 요청 상태·오류 소유)
```

### 🛠️ 개발 단계
1. **Props:** `{ target: { id: string; title: string; version: number } | null; onClose: () => void; onDeleted: () => Promise<void> | void }`.
2. **소유 상태:** `isDeleting`, `errorMessage`, `needsRefreshClose`. `target` 변경 시 `errorMessage`/`needsRefreshClose` 초기화.
3. **삭제 실행 (`handleConfirm`):**
   - `isDeleting || needsRefreshClose`이면 return(중복 클릭 및 불확실 상태 재삭제 차단).
   - Axios DELETE body 전달: `apiClient.delete('/api/tasks/' + target.id, { data: { version: target.version }, timeout: WRITE_TIMEOUT_MS })`.
   - 성공(204) → 토스트("업무가 삭제되었습니다.") → `await onDeleted()` → `onClose()` (목록 재조회 실패는 별도 토스트로 구분 안내).
   - `404` → "이미 삭제되었거나 존재하지 않는 업무입니다." → `onDeleted()` → `onClose()`.
   - `409` → "다른 사용자가 업무를 수정했습니다. 목록을 새로고침한 뒤 다시 시도해 주세요." → `needsRefreshClose = true`로 재삭제 버튼 비활성화(오류 배너 내 보조 안내 `최신 목록을 확인한 뒤 다시 시도해 주세요.` 표시) → `await onDeleted()` (자동 삭제 재시도 금지).
   - `401` → 재로그인 안내. `403` → 서버 메시지 우선 표시(`parsed.message || AUTH_ERROR_MESSAGES.FORBIDDEN`).
   - 불확실 오류(네트워크/타임아웃/`status === null`/500+) → `needsRefreshClose = true`로 재삭제 버튼 비활성화(보조 안내 동일 표시) + `await onDeleted()`로 목록 갱신.
4. **접근성:** `role="alertdialog"`, 대상 업무명을 본문에 텍스트로 명시, 파괴적 버튼(`destructive` 스타일), 취소 버튼 기본 포커스(`onOpenAutoFocus`), Esc로 닫기(요청 중 `hideCloseButton`으로 닫기 버튼 숨김 및 `onEscapeKeyDown`·`onInteractOutside` 닫기 차단).

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** Radix Dialog/AlertDialog + Axios 전용.
- **[하드코딩 금지]:** 타임아웃·안내 문구는 상수화.
- 복구 UI·일괄 삭제 기능 추가 금지.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **E01:** 삭제 확인 팝업에 업무명 표시, 취소 시 목록 유지, 확인 시 204 및 목록 제거·새 세션에서도 삭제 유지.
- **E05:** 삭제 버튼 연속 클릭 차단.
- **E04(공유):** 409 충돌 또는 불확실 오류 시 `needsRefreshClose`로 재삭제를 차단하고 목록을 갱신.
- **M01:** 포커스 복원 및 키보드 Esc 취소.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.

