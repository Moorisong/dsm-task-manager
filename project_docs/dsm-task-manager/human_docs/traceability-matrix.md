# DSM 미니 업무관리 웹앱 — 문서 파일 맵 및 추적성 매트릭스

이 문서는 기획 원문(노션 "프로젝트 개요 및 요구사항")의 각 장·절과 요구사항이 `human_docs`와 `ai_docs`의 어느 파일·섹션에 연결되는지 한눈에 찾을 수 있도록 정리한 안내도입니다. 기획이 변경되면 이 문서와 연결된 대상 문서를 함께 갱신합니다(3-Way 동기화).

## 1. 문서 파일 트리

프로젝트 문서는 진입점(`README.md`), 사람용 개발·인수인계 문서(`human_docs`), AI 작업용 구현 가이드(`ai_docs`) 세 영역으로 나뉩니다.

```text
project_docs/dsm-task-manager/
├── README.md                                              # 문서 진입점, AI 필수 조회 규칙, 테스트 명세 경로
├── human_docs/                                            # 사람용 기획·설계·인수인계 문서
│   ├── traceability-matrix.md                             # (본 문서)
│   ├── overview/dsm-task-manager-overview.md              # 개요, 기술 스택, 시스템 구성, 기능 요구사항, 개발 프로세스
│   ├── frontend/dsm-task-manager-ui-ux.md                 # 페이지별 UI/UX, 확정 인터랙션, 대시보드 정책
│   ├── frontend/dsm-task-manager-frontend-architecture.md # 상태, 데이터 흐름, 화면 계약, 상세 구현 규격
│   ├── backend/dsm-task-manager-backend.md                # 서버 구조, 권한, 업무 정책, 동시성, Discord
│   ├── backend/dsm-task-manager-api.md                    # HTTP API, DTO, 오류 코드, 보안, 쓰기 세부 규격
│   ├── database/dsm-task-manager-database.md              # 논리·물리 스키마, 불변 조건, seed, DB 분리
│   ├── infra/dsm-task-manager-infra.md                    # 홈서버, 배포, 운영, 백업, 장애, 인수인계, 포트
│   └── testing/dsm-task-manager-test-strategy.md          # 테스트 전략, 시나리오 요약(기존 28개 + 승인 U05·U06), 완료 판정
└── ai_docs/                                               # 개발용 AI 서브 에이전트 컨텍스트 가이드
    ├── frontend/
    │   ├── web-common-agent.md      # 레이아웃, 파비콘, 공통 헤더, 세션 만료 배너, 토스트, 상태 배지, Axios, 오류 변환, 유틸·토큰
    │   ├── auth-ui-agent.md         # /, /login, 보호 라우팅, 세션 만료 안내
    │   ├── task-list-agent.md       # /tasks, TasksWorkspace, 목록·필터·정렬 컴포넌트·훅·라우트·응답 가드
    │   ├── task-detail-agent.md     # TaskCard, TaskMemo, 메타·섹션 구성, 카드별 액션 훅
    │   ├── task-form-agent.md       # TaskFormDialog, useTaskForm, 필드·헬퍼·충돌 비교 패널
    │   ├── task-delete-agent.md     # DeleteTaskDialog
    │   └── dashboard-ui-agent.md    # /dashboard, DashboardView, useDashboardData, 가드, Summary/Chart/Table
    ├── backend/
    │   ├── db-agent.md              # Prisma 스키마, SQL 마이그레이션, seed, DB 클라이언트
    │   ├── api-common-agent.md      # 공유 계약(DTO·오류 코드), Route Handler 공통, Origin 검증, 로깅
    │   ├── auth-agent.md            # Auth.js, bcrypt, 세션 8시간, 로그인 실패 제한
    │   ├── user-agent.md            # GET /api/users, 현재 사용자 조회
    │   ├── task-query-agent.md      # GET /api/tasks, GET /api/tasks/:id
    │   ├── task-command-agent.md    # POST/PATCH/DELETE 업무 처리
    │   ├── task-status-agent.md     # PATCH /api/tasks/:id/status, 시간 기록
    │   ├── dashboard-agent.md       # GET /api/dashboard
    │   └── notification-agent.md    # Discord Webhook 완료 알림
    ├── infra/
    │   ├── server-setup-agent.md    # 홈서버 디렉터리, DB 클러스터, 환경변수, Nginx, PM2
    │   └── deploy-ops-agent.md      # 배포 절차, 운영 확인, 백업, 장애 대응, 인수인계
    └── testing/
        └── test-spec.md             # 확정 테스트 전략, 시나리오 명세(U01~U06, I01~I14, E01~E06, M01~M04) 및 파일 매핑
```

### 디렉터리 배치 및 세부 모듈 참고

- **DB 문서 배치 기준:** 기획 원문의 경로 규칙에 따라 AI용 DB 가이드는 `ai_docs/backend/db-agent.md`에 두고, 사람용 DB 설계서는 지침에 맞춰 `human_docs/database/`에 독립 배치합니다.
- **테스트 파일 구성:** `tests/` 디렉터리는 `tests/unit`(6개), `tests/integration`(13개), `tests/e2e`(8개 + `helpers.ts`), `tests/support`(5개) 파일로 구성되어 있습니다.
- **프론트엔드 주요 모듈 매핑:**
  - `task-list-agent.md`: `TasksWorkspace`, `useTaskList`, `useTaskDialogs`, `TaskList`, `TaskFilter`, `TaskStatusFilter`, `TaskSortSelect`, `task-sort`, `task-route.constants`, `task-detail-guard`
  - `task-detail-agent.md`: `TaskCard`, `TaskMemo`, `task-card-meta`, `task-card-sections`, `useTaskCardActions`
  - `task-form-agent.md`: `use-task-form`, `task-form-helpers`, `task-form-fields`, `task-conflict-panel`

## 2. 추적성 매트릭스 (기획 원문 → 문서)

기획 원문의 장·절 기준으로 관련 `human_docs`와 `ai_docs` 위치를 연결했습니다.

| # | 기획 원문 장/절 | human_docs (파일 § 섹션) | ai_docs (파일 § 섹션) |
| :-- | :-- | :-- | :-- |
| 1 | 프로젝트 개요 (프로젝트명·식별자·사용자·목적·방향) | overview §1 | README §1, 모든 agent §1 |
| 2 | 프로젝트 세팅 및 기술 스택 | overview §2 | web-common §2, db-agent §2, auth-agent §2, server-setup §1 |
| 3 | 전체 시스템 구성도·핵심 설계 방향 | overview §3 | api-common §2 |
| 4 | 기능 요구사항 (필수 4·선택 3) | overview §4 | README §3 (기능↔에이전트 표) |
| 5 | 전체 페이지 구성·이동 흐름·설계 범위 | ui-ux §1 | auth-ui §1, task-list §1, dashboard-ui §1 |
| 6 | 로그인 페이지 | ui-ux §2 | auth-ui §1~2 |
| 7 | 업무 목록 페이지 | ui-ux §3 | task-list §1~2, web-common (헤더) |
| 8 | 업무 카드 기본 노출 (메모 1줄 말줄임·빈 영역 제거·조건부 펼치기/접기·아이콘·시간·상태) | ui-ux §4 | task-detail §1~2 |
| 9 | 업무 등록·수정 모달 | ui-ux §5 | task-form §1~2 |
| 10 | 삭제 확인 팝업 | ui-ux §6 | task-delete §1~2 |
| 11 | 업무량 대시보드 | ui-ux §7 | dashboard-ui §1~2 |
| 12 | 공통 UI/UX·제외 범위 | ui-ux §8 | web-common §1~3 |
| 13 | 확정 인터랙션 (담당자 변경) | ui-ux §9.1 | task-form §1·§2 |
| 14 | 확정 대시보드 정책 | ui-ux §9.2, backend §6 | dashboard-ui §1, dashboard-agent §1 |
| 15 | 프론트엔드 기술 근거 (Next.js·TS·Axios·Tailwind·shadcn) | frontend-arch §1 | web-common §2 |
| 16 | 상태 관리·Zustand 도입 기준·기능 독립성 | frontend-arch §2 | web-common §3, 모든 FE agent §3 |
| 17 | 컴포넌트 책임 및 상태 소유권 | frontend-arch §3 | 각 FE agent §2 (소유 상태) |
| 18 | 데이터 흐름 및 갱신 표 | frontend-arch §4 | task-list·task-detail·task-form·task-delete·dashboard-ui §2 |
| 19 | 인터랙션 및 예외 방어 | frontend-arch §5 | web-common §2 (Axios), 모든 FE agent §3 |
| 20 | 구현 단위 및 화면 계약 | frontend-arch §6 | 각 FE agent §1 (완료 기준) |
| 21 | 상세 구현 규격: 경로 표 | frontend-arch §7.1 | auth-ui §2, task-list §2, dashboard-ui §2 |
| 22 | 상세 구현 규격: 입력 규격 표 | frontend-arch §7.2, api §6 | api-common §2 (공유 Zod), task-form §2, auth-ui §2 |
| 23 | 상세 구현 규격: 화면 동작 표·시간 표시 | frontend-arch §7.3 | task-detail·task-form·task-delete §2, web-common (포맷) |
| 24 | HTTP 상태별 UI 처리·타임아웃·HTML 미렌더링 | frontend-arch §7.4 | web-common §2 (오류 변환), 각 FE agent §2 |
| 25 | 백엔드 기술 근거 (Route Handlers·Zod·Auth.js·bcrypt) | backend §1 | api-common §2, auth-agent §2 |
| 26 | 모듈형 모놀리스·독립 Service | backend §2 | api-common §2 (패키지 구조) |
| 27 | Discord Webhook 정책 | backend §7 | notification-agent 전체 |
| 28 | 서버 책임 및 처리 흐름·모듈 표 | backend §3 | api-common §2, 각 BE agent |
| 29 | 동시성 및 완료 처리 | backend §5 | task-command §2, task-status §2, notification §2 |
| 30 | 사용자 권한 표 | backend §4.1 | api-common §2 (guards), task-* §2 |
| 31 | 업무 관리 정책 (등록·단일 담당자·상태·수정·재배정·삭제) | backend §4.2 | task-command §2, task-status §2 |
| 32 | 인증 및 보안·예외 처리 | backend §4.3~4.4, api §4 | auth-agent §2, api-common §2 |
| 33 | 업무량 집계 정책 | backend §6 | dashboard-agent §2 |
| 34 | 기능별 처리 계약 표 | backend §8 | 각 BE agent §1 |
| 35 | HTTP API 및 데이터 계약 (엔드포인트 표·DTO) | api §1~2 | api-common §2 (DTO), user·task-*·dashboard-agent §2 |
| 36 | 오류 코드 표·오류 본문 | api §3 | api-common §2 |
| 37 | 보호 API 보안·로그인 제한·세션 규칙 | api §4 | api-common §2, auth-agent §2 |
| 38 | 쓰기 작업 세부 (등록 멱등·원자 갱신·상태 전이·알림·로그) | api §5 | task-command·task-status·notification·api-common §2 |
| 39 | DB 기술 근거 (PostgreSQL·Prisma) | database §1 | db-agent §1 |
| 40 | 데이터 삭제 및 이력 정책 | database §2 | db-agent §2, task-command §2 |
| 41 | 논리 데이터 모델 | database §3 | db-agent §1 |
| 42 | 데이터 무결성 및 집계 | database §4 | db-agent §2, dashboard-agent §2 |
| 43 | 핵심 데이터 및 불변 조건 (상태별 시각 표) | database §5 | db-agent §2 (CHECK), task-status §2 |
| 44 | 물리 스키마 (User·Task 컬럼 표) | database §6 | db-agent §2 |
| 45 | 인덱스·집계 쿼리 방침 | database §7 | db-agent §2, dashboard-agent §2 |
| 46 | seed·DB 환경 분리·운영 마이그레이션 | database §8 | db-agent §2, server-setup §2, deploy-ops §2 |
| 47 | 기존 환경 (Ubuntu·Node·PM2·PostgreSQL 14.25) | infra §1 | server-setup §1 |
| 48 | 직접 설치 및 서비스 분리 | infra §2 | server-setup §2 |
| 49 | 과제 전용 서버 디렉터리 | infra §3 | server-setup §2 |
| 50 | 비밀정보 및 영속화·배포 전 확인 | infra §4~5 | server-setup §2, deploy-ops §2 |
| 51 | 운영 구성 (도메인·포트·PM2) | infra §6.1 | server-setup §2 |
| 52 | DB (클러스터·환경 DB·권한·pg_hba) | infra §6.2 | server-setup §2 |
| 53 | 환경 설정 (환경변수 목록) | infra §6.3 | server-setup §2, api-common §2 (env) |
| 54 | 배포 절차·Nginx | infra §6.4 | deploy-ops §2, server-setup §2 |
| 55 | 운영 확인 | infra §6.5 | deploy-ops §2 |
| 56 | 백업 및 복구 | infra §6.6 | deploy-ops §2 |
| 57 | 장애 대응 | infra §6.7 | deploy-ops §2 |
| 58 | 인수인계 | infra §6.8 | deploy-ops §2 |
| 59 | 외부 네트워크 포트 할당 정책 | infra §7 | server-setup §2 |
| 60 | 개발 환경 및 품질 도구 | overview §5 | README §2, 모든 agent §3 |
| 61 | 프로젝트 개발 문서 구조 및 AI 참조 규칙 | overview §6 | 루트 AGENTS.md, README §2 |
| 62 | 변경 관리 프로세스·동기화·설계 범위 | overview §7 | README §2 |
| 63 | 테스트 전략·테스트 환경 및 실행 | test-strategy §1~2 | test-spec §1~2 |
| 64 | 단위 테스트 U01~U04 (+승인 U05·U06) | test-strategy §3 | test-spec §3, 각 agent §4 |
| 65 | 통합 및 보안 테스트 I01~I14 | test-strategy §3 | test-spec §4, 각 agent §4 |
| 66 | E2E 테스트 E01~E06 | test-strategy §3 | test-spec §5, 각 FE agent §4 |
| 67 | 수동 QA M01~M04 | test-strategy §3 | test-spec §6, deploy-ops §4 |
| 68 | 완료 판정 및 기록·제외 대상 | test-strategy §4 | test-spec §7 |

## 3. 시나리오 ID ↔ 담당 에이전트 매핑

| 시나리오 | 주 담당 `ai_docs` |
| :-- | :-- |
| U01 | api-common (공유 Zod), task-form, auth-ui |
| U02 | api-common, task-status |
| U03 | api-common, task-status (경과 초), web-common (표시 포맷) |
| U04 | auth-agent |
| U05 (승인) | dashboard-agent, notification-agent, api-common (보조 단위 테스트 5건) |
| U06 (승인) | task-list-agent, task-detail-agent (정렬·마감일·상태 필터 URL) |
| I01 | auth-agent |
| I02 | api-common, task-*, dashboard-agent, user-agent |
| I03, I08 | task-command |
| I04 | task-query |
| I05, I06 | task-command |
| I07 | task-status |
| I09 | task-command, task-status |
| I10 | notification-agent, task-status |
| I11 | dashboard-agent |
| I12 | db-agent |
| I13 | api-common, auth-agent |
| I14 | api-common |
| E01 | task-form, task-delete, task-detail |
| E02 | task-list, task-detail, auth-ui, dashboard-ui |
| E03 | dashboard-ui |
| E04 | task-form, task-detail, task-delete |
| E05 | task-list, task-detail, task-form, task-delete, web-common, auth-ui |
| E06 | auth-ui, web-common, task-list, task-detail |
| M01 | deploy-ops, web-common, auth-ui, task-form, task-delete, dashboard-ui |
| M02 | deploy-ops, notification-agent |
| M03~M04 | deploy-ops, server-setup |

## 4. 기획 확정 사항 및 남은 확인 항목

| 항목 | 상태 | 현황 및 근거 | 확정 시점 |
| :-- | :-- | :-- | :-- |
| DSM 전용 서브도메인 | 확정 | `https://dsm-task.harooo.co.kr` (README 공개 URL) | 최초 배포 완료 |
| 내부 포트 3002(앱)·5433(DB) | 확정 | 앱 `127.0.0.1:3002` (PM2/Nginx 설정), DB `127.0.0.1:5433` — 2026-12-31 읽기 전용 SSH 검수 확인 | 배포 구성 확인 |
| 일반 사용자 제출용 계정 수·아이디 | 확정 | `admin`(관리자, `ADMIN`), `user1~user7`(담당자 1~담당자 7, `USER`). 자동화 테스트 fixture(`admin_a`, `user_b`, `user_c`, `user_d`)와 분리 | 완료 (`prisma/seed-accounts.ts`) |
| 경과 시간 표시의 0 단위 생략 여부 | 확정 | 60초 미만 `'1분 미만'`, 60초 이상은 일·시간·분 조합에서 0인 단위 생략 (예: `1일 3분`, `2시간`, `45분`) | 완료 (`src/shared/time/format.ts`, U03) |
| 별도 저장소 백업 복사 | 미구성 | 현재 운영 환경에서는 동일 서버 `DSM_BACKUPS`만 사용 | - |
| `main` 클러스터 제거 | 범위 밖 | 별도 승인 후 독립 작업으로 진행 | - |
