# Task Card & Status (업무 카드·메모 스크롤·상태 변경) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-ui-ux.md §4](../../human_docs/frontend/dsm-task-manager-ui-ux.md), [dsm-task-manager-frontend-architecture.md §3·§5·§7.3~7.4](../../human_docs/frontend/dsm-task-manager-frontend-architecture.md))
- 카드 표시 항목(중복 없음): 상단(업무명·상태 배지), 중간(담당자·마감일, 메모, 시간 기록), 하단(등록일·상태 변경 버튼·관리자 수정/삭제 버튼). 업무명 최소 높이 없이 실제 줄 수만큼 표시하며 최대 2줄(전체 제목은 title 및 접근성 이름으로 제공). 내용이 없는 메모·시간 기록 영역은 여백까지 완전히 제거한다. PC 그리드는 `lg:items-stretch`로 같은 행의 두 카드끼리만 높이를 맞추고, 모바일은 카드별 콘텐츠 높이로 자동 조절한다.
- **마감일 색상·문구(KST 기준):** 미완료 기준 마감 초과(빨강), 오늘 마감(주황), 1~3일 이내(D-1~D-3, 호박색)를 날짜 옆 배지로 표시한다. 완료와 4일 이상 남은 업무는 중립색이다.
- **등록일 표시(KST 기준):** 카드 최하단 좌측에 `등록일 YYYY-MM-DD`(`formatKstDateTime(task.createdAt).slice(0, 10)`)를 `text-[11px] font-normal tabular-nums text-slate-400`으로 항상 노출한다(아이콘·배지·배경 없음).
- **메모 영역:** `TaskMemo`에서 아이콘 없이 연한 회색 배경(`bg-slate-50`)과 읽기 전용 순수 텍스트(14px)를 기본 **1줄(20px) 말줄임(`line-clamp-1`)**으로 표시한다. 버튼이 없는 메모 전체 너비 기준으로 1줄을 초과할 때만(버튼 자체가 줄바꿈을 유발하지 않도록 비가시 측정 요소로 판정) 카드별 로컬 상태로 펼치기·접기를 제공한다. 측정용 비가시 요소, ResizeObserver 및 웹폰트 로드 완료(`document.fonts` `loadingdone`) 이벤트로 화면 크기·폰트·메모 변경을 감지하고 1줄 이하이면 버튼을 숨기고 접는다. 펼침은 최대 144px 내부 세로 스크롤. 빈 메모(`null`/공백만)는 영역·여백을 완전히 제거(`return null`). 펼치기·접기 버튼은 회색. 긴 단어·URL 자동 줄바꿈 유지.
- **시간 기록(KST):** 배경 및 반복 제목(`시간 기록 (KST)`)을 제거하고, 시계 아이콘(`Clock`, 중간 회색) + 작은 텍스트(12px, `data-testid="task-time-record"`)로 가로 나열(필요 시 줄바꿈)한다. 한국시간(KST) 기준 안내는 목록 상단에 1회만 표시한다. `PENDING`=영역·여백 완전 제거, `IN_PROGRESS`=시작, `COMPLETED`=시작 · 완료 · 소요(`1분 미만` 또는 일·시간·분).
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
├── task-memo.tsx               # 메모 미리보기·펼침 상태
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
   - `401` 및 그 외 불확실 오류(네트워크/타임아웃/5xx 등): 해당 카드만 `isStale: true`, `needsRefresh: true` 설정, **자동 재전송 금지**, "최신 내용 다시 조회" 버튼으로 수동 복구.
3. **단건 재조회 (`reloadTask`):**
   - `GET /api/tasks/:id` 성공 시 `onTaskUpdated(fetched)` 및 stale/loadError 해제(`keepActionError`가 아니면 actionError도 해제).
   - 실패 시 기존 카드 데이터를 유지하되 `isStale: true, needsRefresh: true`로 상태 변경 버튼을 비활성 유지.
4. **표현 (`TaskCard`):**
   - `<article aria-label={task.title}>` 시맨틱 마크업.
   - 메모 박스에 `data-testid="task-memo-box"`, 값이 있으면 접근 가능한 region 및 `aria-label`, 펼쳤을 때 `tabIndex={0}` 부여. 버튼은 `aria-expanded`·`aria-controls` 사용.
   - 하단 액션 바는 진행 시작(파스텔 블루 `border-blue-200 bg-blue-50 text-blue-600`)·완료(파스텔 에메랄드 `border-emerald-200 bg-emerald-50 text-emerald-600`) 아이콘 전용 버튼(텍스트 없음, 로딩 시 `Loader2` 회전), 관리자 수정/삭제 회색 아이콘(삭제 호버 시 빨강), 기존 `aria-label`·`title` 툴팁과 키보드 포커스 유지. 버튼 크기는 모바일 44×44px, sm 이상 36×36px.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** React 로컬 상태 + Axios 전용. 낙관적 업데이트 금지.
- **[하드코딩 금지]:** 전이 가능 상태·버튼 라벨은 `getNextStatus`·`STATUS_ACTION_LABEL` Map 사용.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **U06:** KST 마감일 강조 조건 및 완료 예외.
- **E01:** 등록·수정·재배정·삭제 결과가 클릭/펼침 없이 카드에 즉시 반영.
- **E02:** 본인 업무 진행 시작→완료→시각·경과 시간 표시, 완료 후 버튼 사라짐. 타인 업무에 상태 변경 버튼 미표시.
- **E04:** 카드 A 상태 변경 응답 유실 시 카드 A만 비활성·재조회 요구(타 카드 활성 유지), 재조회 실패 경고 및 복구(`e04-uncertainty.spec.ts`).
- **E05:** 카드 A PATCH 지연 중 카드 B 미오염, 목록 상단 KST 안내 1회 노출, 메모·시간 기록 유무에 따른 영역 완전 제거, 접힘 메모 1줄(20px) 고정 말줄임·넘침 시 펼치기/접기·화면 크기/메모 수정 후 버튼 재판단·PC 행 단위 높이 통일·모바일 개별 높이 자동 조절·아이콘 접근성 이름/툴팁/터치 영역·펼침 스크롤, PC·모바일 가로 스크롤 없음(`e05-async-isolation.spec.ts`, `e05-mobile-a11y.spec.ts`).
- **E06:** XSS 형태 메모 텍스트 표시, 401 시 카드 안내·상단 배너 동시 가시.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.
