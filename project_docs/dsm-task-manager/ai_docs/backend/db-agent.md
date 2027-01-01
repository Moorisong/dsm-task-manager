# DB (Prisma·PostgreSQL) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-database.md](../../human_docs/database/dsm-task-manager-database.md))
- PostgreSQL 14.25 + Prisma. 사용자(1) → 업무(N), 업무는 현재 담당자 1명.
- 논리 삭제(`deletedAt`)만 사용. 담당자 변경 이력·알림 이력·집계 테이블 없음.
- 상태별 시각 불변 조건과 version 비음수는 **SQL 마이그레이션 CHECK**로 강제, 길이·담당자 유효성은 서버 검증 병행.
- 시작·완료 시각 UTC(timestamptz), 마감일은 `date`로 시간대 변환 없이 `YYYY-MM-DD` 왕복.
- 인덱스: PK·UNIQUE 자동 + `Task.assigneeId`만. 복합 인덱스는 성능 문제 확인 시 검토.
- seed: 제출용 관리자 1명 + 일반 사용자 계정, 비밀번호는 환경변수, 재실행 안전(삭제·덮어쓰기 금지). 자동화 테스트 계정과 분리.
- DB 분리: `dsm_dev` / `dsm_test` / `dsm_prod`. 테스트 초기화는 테스트 DB에서만.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
모든 서버 모듈이 공유하는 단일 Prisma 스키마·마이그레이션·DB 클라이언트·seed·테스트 DB 안전장치를 제공한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
prisma/
├── schema.prisma
├── migrations/
│   ├── 20261229000000_init/migration.sql            # prisma migrate dev 생성
│   └── 20261229000001_task_constraints/migration.sql # --create-only 후 CHECK SQL 수기 작성
├── seed.ts                                # 재실행 안전 seed 진입점
└── seed-accounts.ts                       # 제출용 계정 정의(아이디·표시명·역할, 비밀번호 env 키)
src/server/db/prisma.ts                    # PrismaClient 단일 인스턴스 ('server-only')
tests/support/db.ts                        # 테스트 DB 식별 가드·초기화·fixture 헬퍼
```

### 🛠️ 개발 단계
1. **schema.prisma** (Prisma 6 `^6.16.2`, `schema.prisma` 내 `url = env("DATABASE_URL")` 사용)
```prisma
generator client { provider = "prisma-client-js" }
datasource db { provider = "postgresql" url = env("DATABASE_URL") }

enum Role { ADMIN USER }
enum TaskStatus { PENDING IN_PROGRESS COMPLETED }

model User {
  id           String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  username     String   @unique
  displayName  String
  passwordHash String
  role         Role
  createdAt    DateTime @default(now()) @db.Timestamptz(6)
  tasks        Task[]
}

model Task {
  id          String     @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  title       String
  assigneeId  String     @db.Uuid
  assignee    User       @relation(fields: [assigneeId], references: [id], onDelete: Restrict)
  dueDate     DateTime   @db.Date
  memo        String?
  status      TaskStatus @default(PENDING)
  startedAt   DateTime?  @db.Timestamptz(6)
  completedAt DateTime?  @db.Timestamptz(6)
  deletedAt   DateTime?  @db.Timestamptz(6)
  createdAt   DateTime   @default(now()) @db.Timestamptz(6)
  updatedAt   DateTime   @updatedAt @db.Timestamptz(6)
  version     Int        @default(0)
  requestId   String     @unique @db.Uuid
  @@index([assigneeId])
}
```
2. **init 마이그레이션:** `npx prisma migrate dev --name init` (개발 DB에서만).
3. **CHECK 마이그레이션:** `npx prisma migrate dev --create-only --name task_constraints` 후 아래 SQL 작성 → 적용.
```sql
ALTER TABLE "Task" ADD CONSTRAINT "Task_status_timestamps_check" CHECK (
  ("status" = 'PENDING'     AND "startedAt" IS NULL     AND "completedAt" IS NULL) OR
  ("status" = 'IN_PROGRESS' AND "startedAt" IS NOT NULL AND "completedAt" IS NULL) OR
  ("status" = 'COMPLETED'   AND "startedAt" IS NOT NULL AND "completedAt" IS NOT NULL
                            AND "completedAt" >= "startedAt")
);
ALTER TABLE "Task" ADD CONSTRAINT "Task_version_nonnegative_check" CHECK ("version" >= 0);
```
4. **prisma.ts:** `globalThis` 캐시로 개발 HMR 중복 인스턴스 방지. 쿼리 로그는 전 환경에서 비활성(운영 `['error']`, 비운영 `['warn', 'error']` — 메모·비밀정보 로그 금지).
5. **날짜 변환 규칙 (api-common `src/shared/time/date-only.ts`와 연동):** 저장 시 `fromDateOnlyString()`(`new Date(0)` 후 `setUTCFullYear`·`setUTCHours(0, 0, 0, 0)`), 응답 시 `toDateOnlyString()`(`getUTCFullYear`·`getUTCMonth`·`getUTCDate` 패딩 조합). 로컬 시간대 API(`getDate()` 등) 사용 금지.
6. **seed.ts:**
   - `seed-accounts.ts`에 `{ username, displayName, role, passwordEnvKey }[]` 정의. **확정:** `admin`(관리자, `ADMIN`, `SEED_ADMIN_PASSWORD`), `user1~user7`(담당자 1~담당자 7, `USER`, `SEED_USER_PASSWORD`). 자동화 테스트 fixture(`admin_a`, `user_b`, `user_c`, `user_d`)와 분리.
   - 필요한 env 미설정 또는 UTF-8 72바이트 초과 시 즉시 실패(명확한 오류, 비밀번호 값은 출력 금지).
   - `password.ts`가 `server-only`이므로 CLI 시드(`tsx prisma/seed.ts`)에서는 `seed.ts` 내부에 동일 정책(`BCRYPT_COST = 10`, UTF-8 72바이트 상한 검증)을 정의하고 `bcrypt.hash`를 직접 호출한다. 존재 계정은 `upsert({ update: {} })`로 처리 — **기존 계정·업무를 삭제·덮어쓰지 않음**.
   - `package.json` 스크립트(`npm run db:seed`) 또는 Prisma seed 설정(`npx prisma db seed`)으로 실행.
7. **tests/support/db.ts:**
   - `assertTestDatabase()`: `DATABASE_URL`의 DB 이름이 `_test`로 끝나지 않거나 운영 URL과 같으면 throw. 모든 초기화 함수 첫 줄에서 호출.
   - `resetDatabase()`: `TRUNCATE TABLE "Task", "User" RESTART IDENTITY CASCADE` (테스트 DB 한정).
   - fixture 생성기: 관리자 A, 일반 B/C, 업무 없는 D, 각 상태 업무(CHECK 충족 시각 포함). 테스트마다 고유 데이터 생성.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 구현 소스 단일 파일 300줄 초과 금지. fixture가 커지면 `tests/support/fixtures/*.ts`로 분리.
- **[플랫폼 락]:** Next.js(App Router)·TypeScript·Prisma·PostgreSQL 전용(운영 명세 PostgreSQL 14.25, 로컬 개발/테스트는 Homebrew `postgresql@14` disabled로 인해 `postgresql@16` 사용). Docker·NoSQL·다른 ORM 도입 금지.
- **[하드코딩 금지]:** 연결 문자열·비밀번호는 env만 사용. 상태·역할 값은 Prisma enum/공유 상수로만 참조.
- Repository 추상화 계층 금지(Service가 Prisma 직접 사용). 운영 DB에서 `migrate dev`·`migrate reset`·초기화 실행 금지. 파괴적 마이그레이션은 사용자 승인 필수.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **I12 DB 무결성 (실제 테스트 DB):** 존재하지 않는 `assigneeId` FK 위반 거부, 업무가 있는 User 삭제 RESTRICT 거부, `username`·`requestId` UNIQUE 위반 거부, 상태별 시각 CHECK 위반(PENDING+startedAt, IN_PROGRESS+completedAt, COMPLETED+completedAt<startedAt 등) 거부, `version < 0` 거부, seed 2회 실행 시 기존 계정(해시 포함)·업무 보존.
- **테스트 DB 가드:** `_test`가 아닌 URL로 초기화 시도 시 throw되어 어떤 데이터도 변경되지 않음.
- **날짜 왕복:** `2028-02-29` 저장·조회 시 동일 문자열 유지(서버 TZ와 무관).
- 가짜 구현 금지: CHECK를 앱 코드로만 흉내 내지 말고 실제 DB 제약 위반 에러를 검증한다. 모든 테스트 상단에 시나리오 ID·예상 결과 주석.

