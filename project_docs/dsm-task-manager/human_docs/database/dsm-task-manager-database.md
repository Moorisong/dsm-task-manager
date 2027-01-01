# DSM 미니 업무관리 웹앱 — 데이터베이스 설계

이 문서는 PostgreSQL 14.25와 Prisma 기반의 데이터 모델, 무결성 규칙, 물리 스키마 및 환경 분리 기준을 정리합니다. 시스템의 모든 데이터는 `User`와 `Task` 두 핵심 테이블로 관리하며, 업무 삭제는 논리 삭제 방식을 사용합니다.

## 1. 목적 및 기술 선정 근거

| 기술 | 선정 이유 |
| :-- | :-- |
| PostgreSQL 14.25 | 사용자와 업무 간 명확한 관계, 외래키 기반 참조 무결성, 동시 쓰기 및 업무량 집계에 적합하며 향후 관계형 업무 기능 확장에도 대응 가능 |
| Prisma | 스키마 기반 타입 안전한 데이터 접근과 마이그레이션 이력을 제공해 AI와 사람이 동일한 규격으로 개발·유지보수 가능 |

## 2. 데이터 삭제 및 이력 정책

- 논리적 삭제를 위한 삭제 시각 필드(`deletedAt`)를 두며, 삭제된 업무는 모든 일반 조회·집계·변경 대상에서 제외합니다.
- 담당자 변경 이력 테이블, 알림 이력 테이블, 별도 집계 테이블은 도입하지 않습니다.

## 3. 논리 데이터 모델

한 명의 사용자(`User`)는 여러 업무(`Task`)의 현재 담당자가 될 수 있고, 각 업무는 반드시 한 명의 담당자를 가집니다(`1:N`).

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

## 4. 데이터 무결성 및 집계

- **참조·식별 무결성:** 사용자 식별자(`username`)는 고유해야 하며, 업무의 담당자 외래키(`assigneeId`)는 존재하는 사용자를 참조해야 합니다.
- **시각 정합성 및 경과 시간:** 상태에 따라 시작·완료 시각의 정합성을 유지해 완료 시각이 시작 시각보다 앞서지 않도록 제어합니다. 경과 시간은 완료 시각과 시작 시각의 차이로 계산하며, 실제 근로시간으로 해석하지 않습니다.
- **집계 기준:** 현재 담당자 기준으로 상태별 건수를 집계하고, 남은 업무는 미진행과 진행중 건수의 합으로 계산합니다. 경과 시간과 업무량은 원본 데이터에서 계산하며 별도 집계 테이블에 중복 저장하지 않습니다.
- **변경 및 보안 관리:** 스키마 변경은 Prisma 마이그레이션으로 관리하고 테스트 계정은 해시된 비밀번호로 초기화합니다. 실제 비밀정보와 DB 데이터는 Git에 포함하지 않습니다.

## 5. 핵심 데이터 및 불변 조건

| 엔터티 | 관리 항목 | 핵심 제약 |
| :-- | :-- | :-- |
| User | 로그인 식별자, 표시 이름, 비밀번호 해시, 역할 | 고유 로그인 식별자, 해시만 저장 |
| Task | 업무명, 담당자, 마감일, 메모, 상태, 시작·완료·삭제 시각 | 담당자 필수, 유효한 사용자 참조 |

업무 상태별 시각 불변 조건은 다음과 같습니다. 담당자가 변경되더라도 기존 상태와 시간 기록은 그대로 보존됩니다.

| 상태 | 시작 시각 (`startedAt`) | 완료 시각 (`completedAt`) |
| :-- | :-- | :-- |
| 미진행 `PENDING` | 없음 | 없음 |
| 진행중 `IN_PROGRESS` | 필수 | 없음 |
| 완료 `COMPLETED` | 필수 | 필수 (시작 시각 이후 또는 동일) |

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

### 스키마 및 타입 관리 규칙
- Prisma 스키마에서 UUID·`date`·`timestamptz` 네이티브 타입을 명시하고, 상태별 시각 CHECK 제약과 `version` 비음수 제약은 SQL 마이그레이션으로 관리합니다.
- 업무명·메모 길이와 유효한 담당자 여부는 서버 검증을 병행합니다.
- 시작·완료 시각은 UTC로 저장하고, 마감일은 시간대 변환 없이 날짜 문자열 그대로 왕복합니다.

## 7. 인덱스 및 집계 쿼리

- 초기에는 PK·UNIQUE 자동 인덱스와 `Task.assigneeId` 인덱스만 적용합니다. 추가 복합 인덱스는 실제 조회 성능 문제가 확인될 때 검토합니다.
- 대시보드는 삭제되지 않은 Task를 담당자·상태별로 집계한 뒤 User 목록과 결합해 0건인 담당자도 포함해 반환하며, 팀 합계도 같은 집계 결과에서 계산합니다.

## 8. Seed 및 DB 환경 분리

### 초기 계정(Seed)
- 운영 seed로 제출용 관리자 1명(`admin`)과 일반 사용자 7명(`user1`~`user7`) 계정을 생성하며, 자동화 테스트 계정과 분리해 관리합니다.
- 제출용 비밀번호는 운영 비밀정보와 분리하며, seed와 로그인 모두에서 UTF-8 기준 72바이트 초과를 거부합니다.
- 비밀번호는 환경변수에서 읽어 해시 저장하며, 기존 계정이나 업무를 삭제·덮어쓰지 않는 재실행 안전한 seed를 사용합니다.

### 환경 분리 및 마이그레이션
- 개발·테스트·운영 DB를 각각 `dsm_dev`, `dsm_test`, `dsm_prod`로 분리하고 테스트 초기화는 테스트 DB에서만 허용합니다.
- 운영 마이그레이션은 백업과 사용자 승인을 거친 뒤 수행합니다.

## 9. 구현 제약 조건

- Repository 추상화 계층을 도입하지 않고 Service에서 Prisma를 직접 사용합니다.
- 파괴적 스키마 변경이나 데이터 삭제는 사용자 승인 없이 수행하지 않습니다.
- 상세 Prisma 스키마와 SQL CHECK 정의는 [`ai_docs/backend/db-agent.md`](../../ai_docs/backend/db-agent.md)를 따릅니다.
