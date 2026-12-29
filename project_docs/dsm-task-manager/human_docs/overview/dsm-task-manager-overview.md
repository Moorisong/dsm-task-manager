# DSM 미니 업무관리 웹앱 — 프로젝트 개요

## 1. 목적

| 항목 | 내용 |
| :-- | :-- |
| 프로젝트명 | DSM 미니 업무관리 웹앱 |
| 프로젝트 식별자 | `dsm-task-manager` |
| 주요 사용자 | 디자인팀 6~10명 (관리자 및 일반 사용자) |
| 개발 목적 | 업무 배정, 진행 상태 및 담당자별 업무량 관리 |
| 개발 방향 | AI 기반 개발, 사람 중심 유지보수, 기능 독립성 및 확장성 |

---

## 2. 프로젝트 세팅 및 기술 스택

| 구분 | 선정 기술 |
| :-- | :-- |
| 개발 언어 | TypeScript (프론트엔드·백엔드 공통) |
| 프론트엔드 | Next.js App Router · React |
| 백엔드 | Next.js Route Handlers · 독립 Service 모듈 |
| 실행 환경 | Node.js LTS (운영 서버 Node.js 22.22.0) |
| UI 및 스타일 | Tailwind CSS · shadcn/ui |
| 상태 관리 | React 로컬 상태 (Zustand 필요 시 도입) |
| HTTP 통신 | Axios |
| 입력 검증 | Zod |
| 인증 및 비밀번호 보호 | Auth.js · bcrypt |
| 데이터베이스 | PostgreSQL 14.25 |
| ORM | Prisma |
| 아키텍처 | 모듈형 모놀리스 (Modular Monolith) |
| 외부 연동 | Discord Webhook |
| 소스 관리 | GitHub |
| 배포 환경 | 홈서버 직접 설치 · PM2 · 기존 Nginx 및 SSL · SSH |
| 품질 관리 | ESLint · Prettier · Vitest · Playwright |

---

## 3. 전체 시스템 구성

> [!IMPORTANT]
> **핵심 설계 방향** — 하나의 애플리케이션으로 운영하되 기능별 책임, 상태 및 인터랙션을 분리한다. 불필요한 복잡성을 줄이고 변경 영향도와 비의도적 사이드 이펙트를 최소화한다.

```mermaid
flowchart LR
  U["사용자 브라우저"] -->|"HTTPS 443"| N["기존 Nginx + SSL"]
  N -->|"127.0.0.1:3100 (후보)"| APP["Next.js 앱 (PM2 dsm-task-manager, fork 1)"]
  subgraph APP_IN["단일 Next.js 애플리케이션"]
    UI["App Router 페이지·컴포넌트"] -->|"Axios"| RH["Route Handlers"]
    RH --> SV["독립 Service 모듈 (인증·사용자·업무·대시보드·알림)"]
    SV --> PR["Prisma"]
  end
  APP --- APP_IN
  PR -->|"127.0.0.1:5433 (후보)"| DB[("PostgreSQL 14.25 dsm 클러스터 / dsm_prod")]
  SV -->|"완료 알림 (3초 타임아웃)"| DC["Discord 공용 채널 Webhook"]
```

---

## 4. 기능 요구사항

| 구분 | 기능 | 비고 |
| :-- | :-- | :-- |
| 필수 | 역할별 로그인 | 사전 생성 계정, 관리자/일반 사용자 |
| 필수 | 관리자 업무 등록 | 수정·삭제·담당자 변경 포함 |
| 필수 | 업무 상태 변경 | 미진행 → 진행중 → 완료 |
| 필수 | 전체 및 담당자별 업무 조회 | 담당자 필터 |
| 선택 | Discord 완료 알림 | 공용 채널 1개 |
| 선택 | 업무 소요 시간 기록 | 시작·완료 시각, 경과 시간 |
| 선택 | 담당자별 업무량 대시보드 | 관리자 전용 |

세부 기술 선정 근거와 구현 명세는 각 영역 문서에서 설명한다. 제출물 및 일정은 노션 [DSM 실무과제 - 내부 개발 관리](https://app.notion.com/p/DSM-445c945d549281748552c718e3bac9b1?pvs=21)의 제출물 및 일정 항목을 기준으로 관리한다.

---

## 5. 개발 환경 및 품질 도구

> [!IMPORTANT]
> **핵심 개발 방향** — AI 중심 개발과 사람이 직접 이해·검증·수정할 수 있는 유지보수성을 함께 확보한다.

| 구분 | 적용 기준 |
| :-- | :-- |
| 소스 관리 | GitHub 기반 소스 관리 및 최신 중앙 개발 컨벤션 준수 |
| 코드 품질 | ESLint 및 Prettier: 코드 규칙과 스타일 검증 |
| 테스트 | Vitest 및 Playwright: 사용자 승인 시나리오에 따른 단위·통합 및 E2E 검증 |

---

## 6. 프로젝트 개발 문서 구조 및 AI 참조 규칙

중앙 개발 컨벤션은 수정하지 않고 기존 `docs` 및 `.antigravity` 심볼릭 링크를 유지한다. 프로젝트 고유 명세는 `project_docs/dsm-task-manager` 아래에 관리한다.

| 경로 (저장소 기준) | 역할 |
| :-- | :-- |
| `project_docs/dsm-task-manager/README.md` | 문서 진입점, AI 필수 조회 규칙, 테스트 명세 경로 연결 |
| `project_docs/dsm-task-manager/ai_docs/frontend/` | 프론트엔드 구현 명세 |
| `project_docs/dsm-task-manager/ai_docs/backend/` | 백엔드 및 데이터베이스 구현 명세 |
| `project_docs/dsm-task-manager/ai_docs/infra/` | 인프라 및 운영 명세 |
| `project_docs/dsm-task-manager/ai_docs/testing/test-spec.md` | 기존 28개 시나리오, 승인 U05 및 실행·판정 규칙 |
| `project_docs/dsm-task-manager/human_docs/` | 사람용 개발 및 인수인계 문서 |

- 개발 명세 생성 단계에서 확정 테스트 전략과 U01~U04, I01~I14, E01~E06, M01~M04의 기대 결과를 누락 없이 `test-spec.md`에 반영한다.
- 프로젝트 진입점(`README.md`, 저장소 루트 `README.md`)에 테스트 명세 경로와 필수 조회 규칙을 연결한다. 중앙 `AGENT.md` 및 공통 컨벤션의 적용을 유지한다.
- 기능 구현·수정 전 관련 기능 명세와 테스트 명세를 조회하고 기존 테스트를 탐색한다. 승인된 시나리오는 재승인 없이 작성하며 신규 또는 변경 시나리오는 중앙 컨벤션에 따라 승인을 받는다.
- 기존 테스트를 재사용하고 중복 검증을 피한다. 승인된 기대 결과를 임의 변경하지 않는다.
- 개발 중에는 변경 관련 테스트만 선택하고 통합 작업 완료 전 전체 자동화 검증을 수행한다. 실행 순서, 중복 실행 통제, 배포 전 검증 근거 재사용 및 환경 전용 수동 QA는 [test-spec §2·§6](../../ai_docs/testing/test-spec.md)에 따른다.
- AI 에이전트가 테스트 명령을 직접 실행하고 실패 원인 분석·수정·재실행을 수행한다. 결과 및 미검증 항목을 완료 보고에 포함한다. 별도의 테스트 프롬프트 없이 개발 작업에 포함한다.
- 이번 과제에서는 GitHub Actions, Git Hook, 파일 저장 시 자동 실행을 도입하지 않는다.

---

## 7. 변경 관리 프로세스 및 설계 범위

```mermaid
flowchart LR
  A["변경 영향도 분석"] --> B["기능 변경"] --> C["회귀 검증"] --> D["3-Way 동기화 (코드·테스트·문서)"]
```

- 변경 전 직접·간접 의존성과 영향 범위를 분석하고 변경 후 연관 기능 및 기존 독립 기능의 회귀 검증을 수행한다.
- **동기화 및 검증:** 코드·테스트·문서 3-Way 동기화, 사용자 승인 테스트 케이스, 린트 및 실제 브라우저 검증을 적용한다.
- **설계 범위:** 요구사항에 근거한 최소 구조를 유지하고 불필요한 추상화 및 인프라를 도입하지 않는다.

