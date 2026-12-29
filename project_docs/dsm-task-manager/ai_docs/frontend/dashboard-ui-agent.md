# Dashboard UI (업무량 대시보드) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-ui-ux.md §7·§9.2](../../human_docs/frontend/dsm-task-manager-ui-ux.md), [dsm-task-manager-frontend-architecture.md §6~7](../../human_docs/frontend/dsm-task-manager-frontend-architecture.md))
- 경로 `/dashboard`: **관리자 전용**. 일반 사용자는 `/tasks`로 리다이렉트.
- 연동: `GET /api/dashboard`.
- 요약 카드 5개: **전체·미진행·진행중·완료·남은 업무** 수 (`remaining = pending + inProgress`).
- 담당자별 **남은 업무 가로 막대그래프 (CSS 활용 — 차트 라이브러리 미사용)** 및 동일 지표 상세 표.
- 담당자 선택 시 `/tasks?assigneeId=선택ID`로 이동.
- 업무 없는 담당자도 0건으로 표시.
- 화면에 **‘현재 담당자 기준으로 집계됩니다.’** 를 반드시 명시한다.
- 제외: 평균 소요 시간, 주간·월간 통계, 변경 횟수 통계, 개인 생산성·기여도 평가.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
관리자가 팀 전체와 담당자별 업무량을 한눈에 파악하고, 해당 담당자의 업무 목록으로 바로 이동할 수 있게 한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/(protected)/dashboard/
├── page.tsx                    # Server Component: role !== 'ADMIN' → redirect('/tasks'), DashboardView 렌더
├── dashboard-view.tsx          # 'use client' 화면 조합 컨테이너 (헤더·스켈레톤·오류 배너·요약/차트/표 조합)
├── use-dashboard-data.ts       # 'use client' GET /api/dashboard 비동기 조회·취소·401/403 분기 훅
├── dashboard-guard.ts          # isDashboardResponse 런타임 응답 DTO 타입 가드
├── dashboard-summary.tsx       # DashboardSummary (요약 카드)
├── workload-chart.tsx          # WorkloadChart (CSS 진행 현황 그래프)
└── workload-table.tsx          # WorkloadTable (담당자별 지표 상세 표 + 정렬 + 링크)
```

### 🛠️ 개발 단계
1. **page.tsx:** `getCurrentUser()` → 없으면 `/login`, `role !== 'ADMIN'`이면 `redirect('/tasks')`.
2. **dashboard-view.tsx 및 use-dashboard-data.ts (`dashboard-guard.ts`):**
   - `useDashboardData`에서 마운트 시 `GET /api/dashboard` (`timeout: READ_TIMEOUT_MS`, `AbortController`) 호출 후 `isDashboardResponse`로 런타임 응답을 검증한다.
   - 상태: `data: DashboardResponse | null`, `isLoading`, `error`, `isUnauthenticated`.
   - 상단에 기준 문구 고정 표시: **"현재 담당자 기준으로 집계됩니다."** + 수동 "새로고침" 버튼.
   - 로딩·실패(재시도 버튼)·정상(요약 카드 + 막대그래프 + 상세 표) 분기.
   - `403`이면 안내 후 `/tasks` 이동, `401`이면 재로그인 안내.
3. **DashboardSummary:** 전체(`total`), 미진행(`pending`), 진행중(`inProgress`), 완료(`completed`), 남은 업무(`remaining`) 5개 카드. 숫자 `tabular-nums`.
4. **WorkloadChart (순수 CSS):**
   - `maxRemaining = Math.max(...assignees.map(a => a.remaining), 1)` (0 나눗셈 방지).
   - 각 행: 담당자명(`<Link href="/tasks?assigneeId=...">`), 트랙 `div` 내 막대 `div` (`style={{ width: `${(a.remaining / maxRemaining) * 100}%` }}`, 블루 강조색), 숫자 `a.remaining`건.
   - 0건 담당자도 행과 `0` 표시.
5. **WorkloadTable:** 시맨틱 `<table>` (`<thead>`/`<tbody>`/`<th scope>`). 컬럼: 담당자(클릭 시 `/tasks?assigneeId=...`), 전체, 미진행, 진행중, 완료, 남은 업무. 0건 담당자 포함.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** 순수 CSS 막대그래프 전용. Recharts·Chart.js·D3 등 차트 라이브러리 도입 금지.
- **[하드코딩 금지]:** 카드 지표 메타데이터(라벨·키·강조색)는 배열 상수로 정의해 맵핑.
- "현재 담당자 기준으로 집계됩니다." 문구 임의 삭제·수정 금지. 완료 건수를 개인 실적으로 표현하는 문구 금지.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **E03:** 관리자 대시보드에 5개 요약 지표와 담당자별 표/CSS 막대(0건 포함) 표시, "현재 담당자 기준으로 집계됩니다." 문구 존재, 담당자 클릭 시 `/tasks?assigneeId=` 이동 및 필터 결과 일치, 재배정/삭제 후 재조회 시 팀 총합 보존(재배정)·감소(삭제) 및 담당자별 건수 이동 확인.
- **E02(공유):** 일반 사용자가 `/dashboard` 직접 접근 시 `/tasks`로 리다이렉트.
- **M01:** PC·모바일 기본 레이아웃에서 표 가로 스크롤 및 막대그래프 가독성.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.

