# DSM Task Manager

디자인팀을 위한 미니 업무관리 시스템

업무 배정부터 진행 상태 관리, 완료 알림, 담당자별 업무량 파악까지 하나의 웹앱에서 관리합니다.

**[서비스 바로가기](https://dsm-task.harooo.co.kr)**

---

## 주요 기능

| 기능 | 설명 |
| --- | --- |
| 인증 및 권한 관리 | 관리자·일반 사용자 역할별 접근 제어 |
| 업무 관리 | 업무 등록, 수정, 삭제 및 담당자 배정 |
| 진행 상태 관리 | 미진행 → 진행중 → 완료 |
| 업무 조회 | 담당자별(본인 포함)·상태별 필터 및 정렬 조회 |
| 완료 알림 | Discord Webhook 연동 |
| 소요 시간 기록 | 업무 시작부터 완료까지의 시간 기록 |
| 대시보드 | 담당자별 업무량 및 진행 현황 확인 |

## 기술 스택

![Next.js](https://img.shields.io/badge/Next.js-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?logo=prisma&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?logo=vitest&logoColor=white)

| 구분 | 기술 |
| --- | --- |
| Frontend | Next.js · React · TypeScript · Tailwind CSS |
| Backend | Next.js Route Handlers · Auth.js · Zod |
| Database | PostgreSQL · Prisma |
| Testing | Vitest · Playwright |
| Infrastructure | Ubuntu · Nginx · PM2 |
| AI Development | ChatGPT · Antigravity · MCP |

## 개발 원칙

- 명세 기반 AI 에이전트 개발
- 단일 책임 원칙 및 모듈 독립성
- 서버 측 권한 검증 및 데이터 무결성
- 단위·통합·E2E 테스트
- 코드·테스트·문서 3-Way 동기화

## 로컬 실행 및 주요 스크립트

필수 환경변수(`DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL`)와 선택 환경변수(`DISCORD_WEBHOOK_URL`)를 `.env`에 설정합니다. 초기 시드 실행 시에는 `SEED_ADMIN_PASSWORD`, `SEED_USER_PASSWORD`를 별도로 주입합니다. (자세한 환경변수 및 운영 설정은 [인프라·운영 문서](./project_docs/dsm-task-manager/human_docs/infra/dsm-task-manager-infra.md) 참고)

```bash
npm ci
npm run db:generate
npx prisma migrate deploy
npm run db:seed       # 초기 계정 생성 (환경변수 주입 필요)
npm run dev           # 개발 서버 (127.0.0.1:3100)
```

| 스크립트 | 설명 |
| --- | --- |
| `npm run build` | Prisma Client 생성 및 프로덕션 빌드 |
| `npm run start` | 프로덕션 빌드 서버 실행 |
| `npm run lint` | ESLint 검사 (`--max-warnings=0`) |
| `npm run typecheck` | TypeScript 타입 검사 |
| `npm run format:check` | Prettier 포맷 검사 |
| `npm test` / `npm run test:unit` / `npm run test:integration` | Vitest 단위·통합 테스트 |
| `npm run test:e2e` | Playwright E2E 테스트 |

## 프로젝트 문서

- [프로젝트 설계 및 개발 문서](./project_docs/dsm-task-manager/README.md)
- [테스트 명세](./project_docs/dsm-task-manager/ai_docs/testing/test-spec.md)
- [요구사항 추적성 매트릭스](./project_docs/dsm-task-manager/human_docs/traceability-matrix.md)
- [AI 에이전트 개발 지침](./AGENTS.md)

개발 작업 전 AI 에이전트 개발 지침 및 프로젝트 문서 진입점을 확인합니다.

---

DSM International 실무과제 · 2026
