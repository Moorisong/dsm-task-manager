# DSM 미니 업무관리 웹앱 — 데이터베이스 설계

## 1. 목적 및 기술 선정 근거

| 기술 | 근거 |
| :-- | :-- |
| PostgreSQL 14.25 | 사용자와 업무 간 명확한 관계, 외래키 기반 참조 무결성, 동시 쓰기 및 업무량 집계에 적합. 향후 관계형 업무 기능 확장에도 대응 |
| Prisma | 스키마 기반 타입 안전한 데이터 접근과 마이그레이션 이력 제공. AI와 사람이 동일한 규격으로 개발·유지보수 |

## 2. 데이터 삭제 및 이력

- 논리적 삭제를 위한 삭제 시각 필드(`deletedAt`)를 설계하고 삭제 업무는 모든 일반 조회 및 집계에서 제외한다.
- 담당자 변경 이력 테이블은 도입하지 않는다. 알림 이력 테이블·별도 집계 테이블도 두지 않는다.

## 3. 논리 데이터 모델

```mermaid
erDiagram
  User ||--o{ Task : "현재 담당자"
  User {
    uuid id PK
    text username UK
    text displayName
    text passwordHash
    enum role
    timestamptz createdAt
  }
  Task {
    uuid id PK
    text title
    uuid assigneeId FK
    date dueDate
    text memo
    enum status
    timestamptz startedAt
    timestamptz completedAt
    timestamptz deletedAt
    timestamptz createdAt
    timestamptz updatedAt
    integer version
    uuid requestId UK
  }
```

- 사용자(1) → 업무(N): 한 사용자는 여러 업무의 현재 담당자가 될 수 있으며 각 업무는 한 명의 담당자를 가진다.
- 사용자 데이터: 로그인 식별자, 표시 이름, 비밀번호 해시, 역할.
- 업무 데이터: 업무명, 담당자, 마감일, 메모, 상태, 진행 시작·완료 시각, 논리적 삭제 시각.

## 4. 데이터 무결성 및 집계

- 사용자 식별자는 고유해야 하며 담당자 외래키는 존재하는 사용자를 참조한다.
- 상태와 시작·완료 시각의 정합성을 유지하고 완료 시각이 시작 시각보다 앞서지 않도록 한다.
- 경과 시간은 완료 시각과 시작 시각의 차이로 계산한다. 실제 근로시간으로 해석하지 않는다.
- 삭제된 업무를 모든 일반 조회 및 집계에서 제외한다. 현재 담당자 기준으로 상태별 건수를 집계하고 남은 업무는 미진행과 진행중의 합으로 계산한다.
- Prisma 마이그레이션으로 스키마 변경을 관리하고 테스트 계정은 해시된 비밀번호로 초기화한다. 실제 비밀정보와 DB 데이터는 Git에 포함하지 않는다.

## 5. 핵심 데이터 및 불변 조건

| 데이터 | 관리 항목 | 제약 |
| :-- | :-- | :-- |
| User | 로그인 식별자, 표시 이름, 비밀번호 해시, 역할 | 고유 로그인 식별자, 해시만 저장 |
| Task | 업무명, 담당자, 마감일, 메모, 상태, 시작·완료·삭제 시각 | 담당자 필수, 유효한 사용자 참조 |

| 상태 | 시작 시각 (`startedAt`) | 완료 시각 (`completedAt`) |
| :-- | :-- | :-- |
| 미진행 `PENDING` | 없음 | 없음 |
| 진행중 `IN_PROGRESS` | 필수 | 없음 |
| 완료 `COMPLETED` | 필수 | 필수, 시작 이후 또는 동일 |

경과 시간 및 업무량은 원본 데이터에서 계산하며 별도 집계 테이블에 중복 저장하지 않는다. 담당자 변경은 상태와 시간 기록을 보존한다. 삭제된 업무는 조회·집계·변경에서 제외한다.

## 6. 물리 스키마

### 6.1 User — 사용자 테이블

| 컬럼 | PostgreSQL 타입 | NULL | 제약·기본값 |
| :-- | :-- | :-- | :-- |
| `id` | uuid | 불가 | PK, UUID 생성 |
| `username` | text | 불가 | UNIQUE |
| `displayName` | text | 불가 | 표시 이름 |
| `passwordHash` | text | 불가 | bcrypt 해시 |
| `role` | enum | 불가 | `ADMIN` / `USER` |
| `createdAt` | timestamptz | 불가 | `now()` |

### 6.2 Task — 업무 테이블

| 컬럼 | PostgreSQL 타입 | NULL | 제약·기본값 |
| :-- | :-- | :-- | :-- |
| `id` | uuid | 불가 | PK, UUID 생성 |
| `title` | text | 불가 | trim 후 1~100자 |
| `assigneeId` | uuid | 불가 | FK → `User.id`, `ON DELETE RESTRICT` |
| `dueDate` | date | 불가 | 날짜만 저장 |
| `memo` | text | 허용 | 최대 2,000자 |
| `status` | enum | 불가 | `PENDING` 기본, `IN_PROGRESS`, `COMPLETED` |
| `startedAt` | timestamptz | 허용 | 시작 시각 |
| `completedAt` | timestamptz | 허용 | 완료 시각 |
| `deletedAt` | timestamptz | 허용 | 논리 삭제 시각 |
| `createdAt` | timestamptz | 불가 | `now()` |
| `updatedAt` | timestamptz | 불가 | 생성·변경 시 갱신 |
| `version` | integer | 불가 | 0 기본, 변경 시 증가 |
| `requestId` | uuid | 불가 | UNIQUE, 등록 중복 방어 |

- Prisma에서 UUID·date·timestamptz 네이티브 타입을 명시한다.
- 상태별 시각 CHECK 및 version 비음수 제약은 SQL 마이그레이션으로 관리한다.
- 업무명·메모 길이와 유효한 담당자는 서버 검증을 병행한다.
- 시작·완료 시각은 UTC 저장, 마감일은 시간대 변환 없이 날짜 문자열로 왕복한다.

## 7. 인덱스 및 집계 쿼리

- 인덱스는 PK·UNIQUE 자동 인덱스와 Task의 `assigneeId` 인덱스만 초기 적용한다.
- 추가 복합 인덱스는 실제 조회 성능 문제가 확인될 때 검토한다.
- 대시보드는 삭제되지 않은 Task를 담당자·상태별로 집계하고 User 목록과 결합해 0건도 표시한다. 팀 합계는 같은 집계 결과에서 계산한다.

## 8. Seed 및 DB 환경 분리

- 제출용 관리자 1명과 일반 사용자 테스트 계정을 운영 seed로 생성하며 자동화 테스트 계정과 분리한다.
- 제출용 비밀번호는 운영 비밀정보와 분리하고 seed 및 로그인에서 UTF-8 기준 72바이트 초과를 거부한다.
- 비밀번호는 환경변수에서 읽고 해시 저장한다. 기존 계정·업무를 삭제하거나 덮어쓰지 않는 재실행 안전한 seed를 사용한다.
- 개발·테스트·운영 DB를 분리(`dsm_dev`, `dsm_test`, `dsm_prod`)하고 테스트 초기화는 테스트 DB에서만 허용한다.
- 운영 마이그레이션은 백업 및 승인 후 수행한다.

## 9. 구현 제약 조건

- Repository 추상화 계층을 도입하지 않고 Service에서 Prisma를 직접 사용한다.
- 파괴적 스키마 변경·데이터 삭제는 사용자 승인 없이 수행하지 않는다.
- 상세 Prisma 스키마·SQL CHECK 정의는 [`ai_docs/backend/db-agent.md`](../../ai_docs/backend/db-agent.md)를 따른다.

