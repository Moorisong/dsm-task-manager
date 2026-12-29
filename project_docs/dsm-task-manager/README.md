# dsm-task-manager 프로젝트 문서 진입점

> DSM 미니 업무관리 웹앱의 **프로젝트 고유 명세 진입점**이다. 중앙 공통 규칙(`/docs/.antigravity/rules/AGENT.md`, `/docs/agent_docs/conventions/*`)은 심볼릭 링크로 유지하며 본 디렉터리에서 수정하지 않는다.

---

## 1. 프로젝트 요약

| 항목 | 내용 |
| :-- | :-- |
| 프로젝트명 | DSM 미니 업무관리 웹앱 |
| 식별자 | `dsm-task-manager` |
| 사용자 | 디자인팀 6~10명 (관리자 `ADMIN` / 일반 사용자 `USER`) |
| 목적 | 업무 배정, 진행 상태 및 담당자별 업무량 관리 |
| 아키텍처 | Next.js App Router 단일 앱 기반 모듈형 모놀리스 + PostgreSQL 14.25 (Prisma) |

---

## 2. 🚨 AI 에이전트 필수 조회 규칙

기능 구현·수정·테스트 작업 전 아래 순서로 문서를 조회한다. 필수 문서를 조회할 수 없으면 임의로 진행하지 않고 사용자에게 보고한다.

1. **중앙 공통 규칙 (유지·수정 금지):** [저장소 루트 `AGENTS.md`](../../AGENTS.md)의 중앙 문서 조회 절차에 따라 `AGENT.md` 최신 내용을 확인하고, `ConventionsCoreRules.md` 및 작업 유형별 적용 지침을 조회한다.
2. **본 문서** (프로젝트 진입점)
3. **관련 기능 명세:** 아래 §3 표에서 작업 대상 기능의 `ai_docs` 에이전트 가이드
4. **테스트 명세 (필수):** [`ai_docs/testing/test-spec.md`](./ai_docs/testing/test-spec.md) — 기존 28개 시나리오와 승인 U05 및 실행·판정 규칙
5. **기존 테스트 탐색:** `tests/` 하위에서 관련 테스트를 먼저 찾고 재사용한다.

### 에이전트 진입점 확인
- 저장소 루트 [AGENTS.md](../../AGENTS.md)는 Antigravity와 Codex의 공통 진입점으로 사용한다. 중앙 규칙은 `central-docs`, 프로젝트 고유 기능·테스트 규칙은 본 디렉터리에서 관리하며 진입점에 세부 규칙을 복제하지 않는다.
- Antigravity는 프로젝트 최초 연결 시 또는 버전·워크스페이스·규칙 로딩 설정 변경 시 활성 규칙에서 `AGENTS.md` 자동 로드를 확인한다. 확인 후 변경이 없다면 작업마다 반복 검증하지 않는다.
- 자동 로드가 확인되지 않은 환경에서는 작업 시작 전 루트 `AGENTS.md`를 명시적으로 읽고 필수 문서 조회를 수행한다. 자동 로드 검증은 실제 확인 전까지 BLOCKED로 기록한다.

### 테스트 작성·실행 규칙
- `test-spec.md`에 **승인된 시나리오는 재승인 없이 작성**한다. 신규·변경 시나리오는 중앙 컨벤션에 따라 목록을 제시하고 사용자 승인 후 작성한다.
- 승인된 기대 결과를 임의 변경하지 않는다. 기존 테스트를 재사용하고 동일 검증을 계층마다 반복하지 않는다.
- 모든 테스트 상단에 시나리오 ID·검증 시나리오·예상 결과 주석을 작성한다.
- 실행 범위·시점은 [test-spec §2](./ai_docs/testing/test-spec.md)의 변경 영향도별 관련 검증 및 통합 작업 완료 게이트를 따른다. 전체 게이트는 통합 작업 완료 시 수행하고 동일 변경에 대한 작업자별 중복 실행은 피한다. 배포 환경 검증은 §6에 따른다.
- AI 에이전트가 테스트 명령을 직접 실행하고 실패 원인 분석·수정·재실행한다. 결과(PASS/FAIL/BLOCKED)와 미검증 항목을 완료 보고에 포함한다.
- GitHub Actions, Git Hook, 파일 저장 시 자동 실행은 이번 과제에서 도입하지 않는다.

### 변경 관리
변경 영향도 분석 → 기능 변경 → 회귀 검증 → 3-Way 동기화(코드·테스트·`project_docs/dsm-task-manager` 문서). 요구사항에 근거한 최소 구조를 유지하고 불필요한 추상화·인프라를 도입하지 않는다.

---

## 3. 기능 ↔ AI 가이드 매핑

| 기능 (기획 원문) | 구분 | 프론트엔드 가이드 | 백엔드 가이드 |
| :-- | :-- | :-- | :-- |
| 역할별 로그인 | 필수 | [auth-ui-agent](./ai_docs/frontend/auth-ui-agent.md) | [auth-agent](./ai_docs/backend/auth-agent.md) |
| 관리자 업무 등록(수정·삭제 포함) | 필수 | [task-form-agent](./ai_docs/frontend/task-form-agent.md), [task-delete-agent](./ai_docs/frontend/task-delete-agent.md) | [task-command-agent](./ai_docs/backend/task-command-agent.md) |
| 업무 상태 변경 | 필수 | [task-detail-agent](./ai_docs/frontend/task-detail-agent.md) | [task-status-agent](./ai_docs/backend/task-status-agent.md) |
| 전체 및 담당자별 업무 조회 | 필수 | [task-list-agent](./ai_docs/frontend/task-list-agent.md) | [task-query-agent](./ai_docs/backend/task-query-agent.md), [user-agent](./ai_docs/backend/user-agent.md) |
| Discord 완료 알림 | 선택 | task-detail-agent (결과 안내) | [notification-agent](./ai_docs/backend/notification-agent.md) |
| 업무 소요 시간 기록 | 선택 | task-detail-agent, [web-common-agent](./ai_docs/frontend/web-common-agent.md) | task-status-agent |
| 담당자별 업무량 대시보드 | 선택 | [dashboard-ui-agent](./ai_docs/frontend/dashboard-ui-agent.md) | [dashboard-agent](./ai_docs/backend/dashboard-agent.md) |
| 공통 기반 | - | web-common-agent | [db-agent](./ai_docs/backend/db-agent.md), [api-common-agent](./ai_docs/backend/api-common-agent.md) |
| 인프라·운영 | - | - | [server-setup-agent](./ai_docs/infra/server-setup-agent.md), [deploy-ops-agent](./ai_docs/infra/deploy-ops-agent.md) |

### 권장 병렬 개발 순서
```mermaid
flowchart LR
  A["db-agent + api-common-agent"] --> B["auth-agent"]
  B --> C1["user / task-query"]
  B --> C2["task-command"]
  B --> C3["task-status + notification"]
  B --> C4["dashboard-agent"]
  W["web-common-agent"] --> F1["auth-ui"]
  F1 --> F2["task-list"]
  F2 --> F3["task-detail / task-form / task-delete"]
  F1 --> F4["dashboard-ui"]
```
공유 계약(`src/shared/**`)은 api-common-agent가 소유하며 프론트·백엔드 작업은 이 계약만을 기준으로 병렬 진행한다.

---

## 4. 사람용 문서 (human_docs)

- [추적성 매트릭스·파일 맵](./human_docs/traceability-matrix.md)
- [프로젝트 개요](./human_docs/overview/dsm-task-manager-overview.md)
- [UI/UX 설계](./human_docs/frontend/dsm-task-manager-ui-ux.md) · [프론트엔드 아키텍처](./human_docs/frontend/dsm-task-manager-frontend-architecture.md)
- [백엔드 설계](./human_docs/backend/dsm-task-manager-backend.md) · [HTTP API 계약](./human_docs/backend/dsm-task-manager-api.md)
- [데이터베이스 설계](./human_docs/database/dsm-task-manager-database.md)
- [인프라·운영·인수인계](./human_docs/infra/dsm-task-manager-infra.md)
- [테스트 전략](./human_docs/testing/dsm-task-manager-test-strategy.md)
- 제출물: [사용자 가이드](./human_docs/submission/user-guide.md) · [AI 활용 메모](./human_docs/submission/ai-usage-memo.md)

제출물 및 일정은 노션 [DSM 실무과제 - 내부 개발 관리](https://app.notion.com/p/DSM-445c945d549281748552c718e3bac9b1?pvs=21)의 제출물 및 일정 항목을 기준으로 관리한다.

