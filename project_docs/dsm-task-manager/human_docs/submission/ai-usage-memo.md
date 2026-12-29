# DSM 미니 업무관리 웹앱 — AI 활용 메모

본 문서는 DSM 미니 업무관리 웹앱(`dsm-task-manager`) 개발 과정에서 AI 에이전트를 실제로 활용한 방식, 발생한 기술적 문제와 사람의 판단·수정 내역, 검증된 범위와 미검증(BLOCKED) 범위를 사실 그대로 기록한다.

---

## 1. 기획 원문 → 구조화 명세 작성

- `SubAgentDocGenerator.md` 절차를 적용해 노션 기획 원문("프로젝트 개요 및 요구사항")을 개발 가능한 구조화 명세 **29개 문서**로 분리 작성했다.
  - 진입점: `project_docs/dsm-task-manager/README.md` (1개)
  - 사람용 명세(`human_docs/`): 개요, UI/UX, 프론트엔드 아키텍처, 백엔드, API 계약, DB, 인프라, 테스트 전략, 추적성 매트릭스 (9개)
  - AI 에이전트 가이드(`ai_docs/`): 프론트엔드 7개, 백엔드 9개(DB 포함), 인프라 2개, 확정 테스트 명세 `test-spec.md` 1개 (19개)
- [추적성 매트릭스](../traceability-matrix.md)에 기획 원문 68개 항목 ↔ 문서 섹션 ↔ 28개 테스트 시나리오(U01~U04, I01~I14, E01~E06, M01~M04)를 연결하고, 기획 미확정 항목(TBD)을 별도 표로 분리했다.

---

## 2. 중앙 컨벤션 및 품질 규칙 강제 적용

- 저장소 루트 `AGENTS.md`를 공통 진입점으로 두고, 중앙 문서(`docs/.antigravity/rules/AGENT.md`, `ConventionsCoreRules.md`, `ConventionsWebConventions.md`, `LintRules.md`)를 작업 전 필수 조회하도록 유지했다. 중앙 `docs/`와 `.antigravity/` 심볼릭 링크는 수정하지 않았다.
- **파일 300줄 제한:** 모든 소스·문서 파일이 300줄을 초과하지 않도록 관리하고 초과 시 역할별 모듈로 분리했다.
- **3-Way 동기화:** 요구사항·구조 변경 시 코드·테스트·`project_docs/dsm-task-manager/` 문서를 함께 최신화했다.
- **자동 검증 기준:** ESLint `--max-warnings=0`, TypeScript `tsc --noEmit`, Prettier 형식 검사, 승인된 테스트 시나리오 상단 주석 규약을 적용했다.

---

## 3. 병렬 AI 에이전트 워크플로우 계층 분리 구현

- `run_workflow` 기반 병렬 에이전트 구성을 활용해 공유 계약(`src/shared/**`)을 먼저 고정한 뒤 계층별 구현을 분리 수행했다.
  - **DB 계층:** Prisma 스키마, SQL 마이그레이션, seed 계정 분리(`prisma/seed-accounts.ts`), DB 무결성 제약(FK·UNIQUE·CHECK).
  - **공통·보안 계층:** 공유 Zod 스키마·DTO·오류 코드·시간 유틸, Route Handler 공통 가드·Origin 검증·로깅.
  - **백엔드 계층:** Auth.js 인증·8시간 절대 만료·로그인 실패 제한, 사용자·업무 조회/등록/수정/삭제/상태 변경·대시보드 집계·Discord 완료 알림 서비스.
  - **프론트엔드 계층:** 로그인 화면, 업무 목록·담당자 필터, 카드형 기본 노출 업무 목록, 등록·수정·충돌 비교 다이얼로그, 삭제 확인 팝업, 업무량 대시보드.
  - **인프라·테스트 계층:** 환경설정·배포·운영 명세, 단위·통합·E2E 테스트 작성 및 실행.

---

## 4. 발견된 실제 기술적 문제와 사람의 판단·수정 사례

| 문제 상황 | 원인 및 대응 |
| :-- | :-- |
| **`next-auth@5.0.0-beta.29` 클라이언트 `signIn()` 429 처리 오류** | 서버가 429 응답을 돌려줄 때 클라이언트가 JSON 본문의 `data.url`을 파싱하며 오류가 깨지는 문제를 확인했다. `src/app/api/auth/[...nextauth]/route.ts`에서 `x-auth-return-redirect: 1` 요청에 429 JSON과 `url` 필드를 함께 반환하도록 감싸고, `login-form.tsx`에서 `result.status === 429 \|\| result.code === 'rate_limited'`를 함께 판별하도록 수정했다. |
| **Next.js 15 Route Validator와 테스트 호출 충돌** | 단일 `withApiHandler` 시그니처가 정적 Route와 동적(`[id]`) Route의 타입 검사 및 테스트 직접 호출을 동시에 만족하지 못했다. `src/server/http/with-api-handler.ts`를 정적용 `withApiHandler`와 동적용 `withDynamicApiHandler`로 분리해 두 경로를 양립시켰다. |
| **개발 환경 `localhost` / `127.0.0.1` Origin 불일치** | 로컬 개발 서버(`127.0.0.1:3100`)와 브라우저 접속 호스트(`localhost:3100`) 차이로 변경 요청이 403으로 차단됐다. `src/server/http/origin.ts`의 `getAllowedOrigins`에서 `NODE_ENV === 'development'`이고 `http:` 루프백일 때만 동일 포트의 두 별칭을 허용하고, 운영·테스트 환경은 설정된 `AUTH_URL` 단일 Origin만 엄격 허용하도록 유지했다. |
| **상태 변경 커밋 후 재조회 경쟁 상태** | 갱신 커밋 직후 후속 수정·삭제가 발생하면 재조회 시점의 결과가 반환·알림에 섞일 수 있었다. `src/server/tasks/task-status.service.ts`에서 단일 `prisma.$transaction` 안의 `updateMany` 직후 `TASK_SELECT`로 DTO 스냅샷을 확보해, 응답과 Discord 완료 알림이 갱신 시점 데이터를 유지하도록 수정했다. |
| **상세 모달 → 카드형 기본 노출 UX 전환** | PC와 모바일에서 별도 클릭·펼침 없이 모든 업무 정보를 즉시 확인하도록 기존 모달/아코디언 설계를 카드형 기본 노출(`task-card.tsx`, `task-card-sections.tsx`)로 전환했다. PC 2열·모바일 1열 그리드와 고정 높이 메모 영역(PC `96px` / 모바일 `80px`, 내부 스크롤)을 적용해 가독성과 조작성을 높였다. |
| **불확실성/재조회 실패 시 중복 변경 방어 및 300줄 분리** | 409 충돌·403 권한 변경·네트워크/타임아웃 등으로 최신 상태가 불확실할 때 `isStale`·`needsRefresh`·`requiresLatestCheck`·`needsRefreshClose` 플래그로 변경/저장/삭제 버튼을 비활성화해 명시적 재확인 전 재제출을 막았다. 또한 Prettier 적용 후 300줄을 초과한 3개 파일을 모듈로 분리해(예: `task-form-fields.tsx`, `task-form-helpers.ts` 분리로 `task-form-dialog.tsx` 299줄 유지) 규칙을 준수했다. |

---

## 5. 테스트 검증 및 미검증(BLOCKED) 범위

아래 수치는 아코디언 전환 후 기존 실행 기록([test-spec §7](../../ai_docs/testing/test-spec.md))과 동기화한 값이며, 문서 갱신 자체가 재실행을 의미하지 않는다.

| 검증 범위 | 실행 환경 | 결과 | 비고 |
| :-- | :-- | :--: | :-- |
| 단위 `U01~U04 (+U05)` | 로컬 macOS · Node v25.4.0 · Vitest 3.2.7 | **PASS** | `npm run test:unit` — 5개 파일, 25/25 PASS |
| 통합 `I01~I14` | 로컬 macOS · PostgreSQL 16 (`dsm_test`) · Vitest 3.2.7 | **PASS** | `npm run test:integration` — 13개 파일, 40/40 PASS (7.56s) |
| E2E `E01~E06` | 로컬 macOS · Chromium · `next start` (`dsm_test`) · Playwright 1.66 | **PASS** | `npm run test:e2e` — 8개 spec, 18/18 PASS (18.0s) |
| 수동 QA `M01~M04` | 홈서버 운영 목표 환경 (Ubuntu 22.04.5 LTS · Node.js 22.22.0 · PostgreSQL 14.25) | **BLOCKED** | 배포 후 수행 필요 (UI/접근성, Discord 실채널 연동, HTTPS/포트 차단/기존 서비스 격리, DB 백업 복원·비밀정보 `0600`·로그 마스킹) |

> **검증 한계:** 자동화 테스트 통과 환경(Node 25 / PostgreSQL 16)은 운영 목표 환경(Node 22 / PostgreSQL 14.25)과 메이저 버전이 다르다. 실제 배포 전 운영 환경에서의 빌드·마이그레이션·수동 QA(`M01~M04`)를 완료해야 최종 운영 검증이 끝난다.

---

## 6. 사람의 주요 의사결정

- **단일 담당자 모델 유지:** 다중 담당자·변경 이력·개인 실적 평가 기능을 제외하고 업무당 단일 담당자 및 현재 담당자 기준 집계 정책을 확정했다.
- **추가 단위 테스트(`U05`) 승인:** 기존 28개 시나리오를 유지하면서 승인 절차에 따라 추가 단위 검증(`U05`)을 반영했다.
- **카드형 기본 노출 UX 전환 승인:** 별도 모달·아코디언 펼침 대신 PC 2열·모바일 1열 카드에서 업무 정보를 즉시 확인하는 UI 전환을 승인했다.
- **메이저 의존성 취약점 보류 판단:** 프레임워크·라이브러리의 파괴적 메이저 업그레이드는 과제 범위 내에서 회귀 위험이 커 보류하고, 현 고정 버전으로 동작 검증을 마친 뒤 배포 시 재점검하기로 판단했다.
- **커밋·배포 승인 통제:** AI 에이전트의 임의 커밋·푸시·배포를 금지하고, 모든 반영과 운영 작업은 사람의 명시적 승인 후 진행하도록 통제했다.

> 참고: 본 메모는 작성 시점의 프로젝트 문서와 실제 소스 코드 기준으로 정리했으며, 미확정 운영 URL·계정 정보와 미실행 수동 QA(`M01~M04`)는 완료로 표기하지 않았다.
