# Dashboard (업무량 집계 API) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-backend.md §6](../../human_docs/backend/dsm-task-manager-backend.md), [dsm-task-manager-database.md §7](../../human_docs/database/dsm-task-manager-database.md))
- `GET /api/dashboard` — **관리자 전용**, 입력 없음, `200 {totals, assignees}`.
- `totals`: `total, pending, inProgress, completed, remaining` 정수 건수. `assignees`: 동일 지표 + `assigneeId`, `assigneeName`.
- 삭제되지 않은 업무를 **현재 담당자 기준**으로 집계. `remaining = pending + inProgress`.
- 업무 없는 사용자도 0으로 반환. 팀 합계는 같은 집계 결과에서 계산(재배정 시 팀 총합 유지).
- 완료 건수 = 현재 담당자의 완료 업무 수(개인 실적 아님). 변경 이력·변경 횟수·생산성 통계 제외. 평균 소요 시간·주간·월간 통계 제외.
- 별도 집계 테이블 없이 원본 데이터에서 계산.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
단일 groupBy 집계 결과와 사용자 목록을 결합해 0건 담당자를 포함한 일관된 집계를 제공한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
src/app/api/dashboard/route.ts             # GET → withApiHandler({ access:'admin', mutation:false, action:'GET_DASHBOARD' })
src/server/dashboard/
├── dashboard.service.ts                   # getDashboard(): Promise<DashboardResponse>
└── workload-aggregator.ts                 # aggregateWorkload(users, groupRows) — 순수 함수
```

### 🛠️ 개발 단계
1. **조회 (동일 시점 일관성):** `prisma.$transaction([ user.findMany(USER_SUMMARY_SELECT, 정렬 displayName→id), task.groupBy({ by: ['assigneeId','status'], where: { deletedAt: null }, orderBy: [{ assigneeId: 'asc' }, { status: 'asc' }], _count: { _all: true } }) ])`.
2. **aggregateWorkload (순수):**
   - 사용자별 초기값 `{ total:0, pending:0, inProgress:0, completed:0, remaining:0 }`.
   - `STATUS_TO_METRIC = new Map([['PENDING','pending'],['IN_PROGRESS','inProgress'],['COMPLETED','completed']])`로 카운트 누적.
   - `total = pending + inProgress + completed`, `remaining = pending + inProgress`.
   - `totals`는 `assignees` 배열의 합으로 계산(별도 쿼리 금지).
   - `assignees` 순서는 사용자 목록 순서(displayName → id) 유지.
3. **route.ts:** `jsonOk({ totals, assignees })`.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** Prisma groupBy + 순수 함수 집계. 집계 테이블·materialized view·캐시 도입 금지.
- **[하드코딩 금지]:** 상태→지표 매핑은 Map 상수로만 정의.
- 일반 사용자 접근은 `withApiHandler`의 admin 가드로 403(서비스 진입 전 차단).

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **I11 집계:** 현재 담당자별 상태·잔여 건수 정확, 업무 없는 사용자 D 모든 지표 0, 삭제 업무 제외, 재배정 전후 팀 `total` 동일·이전 담당자 −1·신규 담당자 +1, `totals`가 담당자 합과 일치.
- **I02:** 미인증 401, 일반 사용자 403, 관리자 200.
- **U05(aggregateWorkload):** 빈 업무·단일 상태·혼합 상태 입력에서 `remaining = pending + inProgress` 유지 — I11과 중복되지 않는 경계(빈 사용자 목록 포함)만 작성.
- 각 테스트 상단 시나리오 ID·예상 결과 주석.

