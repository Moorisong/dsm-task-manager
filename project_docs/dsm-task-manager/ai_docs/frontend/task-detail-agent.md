# Task Card & Status (업무 카드·메모 스크롤·상태 변경) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-ui-ux.md §4](../../human_docs/frontend/dsm-task-manager-ui-ux.md), [dsm-task-manager-frontend-architecture.md §3·§5·§7.3~7.4](../../human_docs/frontend/dsm-task-manager-frontend-architecture.md))
- 카드 표시 항목(중복 없음): 상단(업무명·상태 배지), 중간(담당자·마감일, 메모, 시간 기록), 하단(상태 변경 버튼·관리자 수정/삭제 버튼). 동일 행 카드 높이와 하단 버튼 위치를 `h-full` + `flex-col justify-between`으로 통일한다.
- **마감일 색상·문구(KST 기준):** 달력 아이콘 옆에 `'마감일'` 텍스트를 표시한다. `COMPLETED` 및 미래 마감일은 기존 표시 유지(`text-slate-700`). 미완료 업무(`PENDING`/`IN_PROGRESS`)는 `isPastDueDate(dueDate, todayKst)` 시 빨간색(`text-red-600`) + `'마감 초과'`, `dueDate === todayKst` 시 주황색(`text-orange-600`) + `'오늘 마감'`을 동일 색상 텍스트로 병기한다.
- **등록일 표시(KST 기준):** 카드 최하단 좌측에 `등록일 YYYY-MM-DD`(`formatKstDateTime(task.createdAt).slice(0, 10)`)를 `text-[11px] font-normal tabular-nums text-slate-400`으로 항상 노출한다(아이콘·배지·배경 없음).
- **메모 영역:** 읽기 전용 순수 텍스트 렌더링(XSS 방어). PC `96px`(`md:h-[96px]`) / 모바일 `80px`(`h-[80px]`) 고정 높이, `overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-words [overflow-wrap:anywhere]`, 키보드 `tabIndex={0}` 포커스 스크롤. 빈 메모(`null`/공백만)는 동일한 메모 영역에 연한 회색(`text-slate-400`)으로 `'등록된 메모가 없습니다.'`를 중앙 배치한다.
- **시간 기록(KST):** `PENDING`=생략, `IN_PROGRESS`=시작 시각, `COMPLETED`=시작·완료 시각 + 확정 경과 시간(`1분 미만` 또는 일·시간·분).
- **상태 변경:** 관리자 또는 현재 담당자만 다음 상태 버튼 표시(서버 최종 검증). `PATCH /api/tasks/:id/status` (`{status, version}`). 완료는 버튼 없음.
- **카드별 격리:** 한 카드의 `isUpdating`/`isReloading`/`isStale`/`needsRefresh`/`loadError`/`actionError`는 다른 카드에 영향을 주지 않는다.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
카드별 상태 변경·오류·불확실성 복구 로직을 `useTaskCardActions` 훅으로 격리하고, `TaskCard`는 순수 표현 컴포넌트로 유지한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/(protected)/tasks/
├── use-task-card-actions.ts    # 'use client' 카드 ID별 상태 변경·단건 재조회·불확실성 방어 훅
├── task-card-meta.ts           # 카드 액션 상태 타입·불변 맵 헬퍼·다음 상태(toActionStatus)·마감일 메타(getDueDateMeta)
├── task-card-sections.tsx      # 'use client' 카드 내 시간 기록 블록(TaskTimeRecordSection)·경고 배너(TaskCardAlertsSection)
└── task-card.tsx               # 'use client' 콤팩트 업무 카드 순수 표현 컴포넌트
```

### 🛠️ 개발 단계
1. **훅 인터페이스 (`useTaskCardActions`):**
   - 입력: `{ onTaskUpdated, onAfterTaskMutated, onTaskMissing }`.
   - 반환: `{ cardStates: ReadonlyMap<string, TaskCardActionState>, handleStatusChange, reloadTask, clearCardState, pruneCardStates }`.
   - `updatingIdsRef` (`Set<string>`): 동일 카드 중복 클릭 차단(다른 카드는 독립 실행).
   - `reloadAbortMapRef` / `reloadSeqMapRef`: 카드별 단건 `GET /api/tasks/:id` 취소 및 역전 방어. 언마운트 시 전체 abort.
2. **상태 변경 (`handleStatusChange`):**
   - `isUpdating || isReloading || needsRefresh || isStale`이면 즉시 return.
   - 성공 시: `onTaskUpdated(res.data.task)`로 해당 카드 즉시 교체, 카드 오류/stale 정리, `notification === 'failed'`면 warning 토스트 아니면 success 토스트, 이어서 `onAfterTaskMutated()` (무음 동기화; 실패 시 별도 경고 토스트).
   - `404`: `TASK_MESSAGES.NOT_FOUND` 토스트 + `onTaskMissing(taskId)`.
   - `409`/`403`: 해당 카드만 `actionError`, `isStale: true`, `needsRefresh: true` 설정 후 `reloadTask(taskId, { keepActionError: true })` (자동 재전송 금지).
   - `401`/네트워크/타임아웃/5xx: 해당 카드만 `isStale: true`, `needsRefresh: true` 설정, **자동 재전송 금지**, "최신 내용 다시 조회" 버튼으로 수동 복구.
3. **단건 재조회 (`reloadTask`):**
   - `GET /api/tasks/:id` 성공 시 `onTaskUpdated(fetched)` 및 stale/loadError 해제(`keepActionError`가 아니면 actionError도 해제).
   - 실패 시 기존 카드 데이터를 유지하되 `isStale: true, needsRefresh: true`로 상태 변경 버튼을 비활성 유지.
4. **표현 (`TaskCard`):**
   - `<article aria-label={task.title}>` 시맨틱 마크업.
   - 메모 박스에 `data-testid="task-memo-box"`, `role="region"`, `aria-label="{title} 메모"`, `tabIndex={0}` 부여.
   - 하단 액션 바 버튼 높이 통일(`size="sm"`, `h-8`), 상태 변경 버튼 좌측·관리자 수정/삭제 버튼 우측.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** React 로컬 상태 + Axios 전용. 낙관적 업데이트 금지.
- **[하드코딩 금지]:** 전이 가능 상태·버튼 라벨은 `getNextStatus`·`STATUS_ACTION_LABEL` Map 사용.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **E01:** 등록·수정·재배정·삭제 결과가 클릭/펼침 없이 카드에 즉시 반영.
- **E02:** 본인 업무 진행 시작→완료→시각·경과 시간 표시, 완료 후 버튼 사라짐. 타인 업무에 상태 변경 버튼 미표시.
- **E04:** 카드 A 상태 변경 응답 유실 시 카드 A만 비활성·재조회 요구(타 카드 활성 유지), 재조회 실패 경고 및 복구(`e04-uncertainty.spec.ts`).
- **E05:** 카드 A PATCH 지연 중 카드 B 미오염, 짧은/긴(내부 스크롤)/빈(고정 영역 및 ‘등록된 메모가 없습니다.’ 안내) 메모 정책, PC·모바일 가로 스크롤 없음(`e05-mobile-a11y.spec.ts`).
- **E06:** XSS 형태 메모 텍스트 표시, 401 시 카드 안내·상단 배너 동시 가시.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.
