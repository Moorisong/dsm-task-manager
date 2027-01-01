# DSM 미니 업무관리 웹앱 — 인프라·운영·인수인계

이 문서는 홈서버 운영 환경, 디렉터리·DB·네트워크 구성, 배포 절차, 백업·장애 대응 및 인수인계 시 알아야 할 제약을 정리합니다. Docker를 사용하지 않고 기존 홈서버의 Nginx, SSL, PM2, PostgreSQL 14.25 환경에 직접 설치해 운영하는 구조입니다.

## 1. 기존 환경 (사용자 제공 정보)

- 홈서버의 기존 Nginx, SSL, PM2 및 외부 SSH 접속 환경을 활용합니다.
- 운영 서버 환경은 Ubuntu 22.04.5 LTS(x86_64), Node.js 22.22.0, PM2 6.0.14이며 기존 PostgreSQL 14.25를 재사용합니다.
- 최초 배포에는 DSM 전용 `dsm` 클러스터를 기존 `main` 클러스터와 독립적으로 구축해 사용합니다. 기존 `main` 클러스터 제거는 의존성·백업 확인과 별도 사용자 승인을 거쳐 독립 작업으로 진행합니다.
- PostgreSQL 14의 업스트림 지원이 종료되었으므로 Ubuntu 패키지 보안 유지 여부를 확인합니다.

> [!NOTE]
> **2026-12-31 읽기 전용 SSH 검수 확인 사항:** `dsm`(5433)과 `main`(5432) 클러스터 모두 `online` 상태이며, Ubuntu `jammy-security/main` 저장소의 `postgresql-14` (`14.25-0ubuntu0.22.04.2`) 최신 패키지가 적용 중입니다.

## 2. 직접 설치 및 서비스 분리

- Docker 없이 기존 PostgreSQL 14.25를 재사용해 DSM 전용 클러스터와 DB 계정을 구성합니다.
- 기존 PM2로 DSM 앱을 독립 프로세스로 관리하며 Nginx·SSL·SSH를 활용합니다.
- DB는 로컬 연결만 허용하고 외부 포트는 공개하지 않으며, 기존 서비스와 포트·디렉터리·PostgreSQL 클러스터(`dsm`)를 분리합니다.

## 3. 과제 전용 서버 디렉터리

| 경로 식별자 | 디렉터리 이름 | 역할 |
| :-- | :-- | :-- |
| `DSM_ROOT` | `dsm-task-manager` | 홈 디렉터리 내 과제 전용 루트 |
| `DSM_APP` | `app` | Next.js 소스 및 빌드 |
| `DSM_DB_DATA` | `database` | PostgreSQL 전용 클러스터 데이터 |
| `DSM_BACKUPS` | `backups` | DB 백업 |
| `DSM_LOGS` | `logs` | 과제 서비스 로그 |
| `DSM_CONFIG` | `config` | 과제 운영 설정 |

- 디렉터리 이름은 논리적 구성 기준이며 실제 경로는 환경 설정의 경로 식별자로 관리합니다.
- PostgreSQL 실행 프로그램, 시스템 서비스 등록, Nginx 활성 설정과 SSL 인증서는 시스템 영역에 유지합니다.
- DB 데이터 디렉터리는 PostgreSQL 서비스 계정에 필요한 최소 접근 권한만 부여하고 Git에서 제외합니다. 백업은 `pg_dump` 등 일관성 있는 방식으로 수행합니다.

## 4. 비밀정보 및 영속화

환경변수로 비밀정보를 관리하고 DSM 전용 데이터 디렉터리에 DB 데이터를 영속화합니다.

## 5. 배포 전 확인

배포 전에는 아래 항목을 점검합니다.
- 기존 `main` 클러스터의 데이터·서비스 의존성과 백업 필요 여부
- Ubuntu PostgreSQL 보안 유지 여부
- 포트 충돌, 인증서 적용 범위 및 기존 서비스 격리 상태

## 6. 운영 명세

### 6.1 운영 구성

#### 공개 URL 및 Nginx
- 공개 URL은 `https://dsm-task.harooo.co.kr` (README와 일치)이며, HTTPS 443과 HTTP 80 → 301 HTTPS 리다이렉트를 제공합니다.
- 저장소의 Nginx 파일은 적용 시 도메인·인증서 값을 채우는 템플릿입니다.
- 실제 활성 설정(`/etc/nginx/sites-enabled/dsm-task-manager`)은 Certbot SSL 관리(`listen 443 ssl;`, `proxy_pass http://127.0.0.1:3002`, `Host`/`X-Real-IP`/`X-Forwarded-Proto`, `proxy_read_timeout 30s`, `proxy_next_upstream off`)를 사용합니다.
- `sudo nginx -t` 문법·설정 검사(`syntax is ok`, `test is successful`) 및 외부 HTTPS `HTTP/2 200` 응답을 확인했습니다. 참고로 템플릿의 `proxy_http_version 1.1` 및 블록 내 `http2` 지시어는 운영 블록에 기재되어 있지 않습니다.

#### 애플리케이션 및 방화벽 상태
- Next.js 앱(`127.0.0.1:3002`)과 PostgreSQL `dsm`(`127.0.0.1:5433`)은 2026-12-31 읽기 전용 SSH 검수로 확인했으며, 배포된 `src/`·`prisma/` 파일 해시는 저장소와 일치합니다.
- `sudo ufw status verbose` 확인 결과 UFW는 `active`(기본 incoming `deny`)이며 `5433/tcp`는 차단 규칙이 적용 중입니다.
- 다만 `3002/tcp` 및 `3000:3100/tcp`에는 `ALLOW IN Anywhere`(IPv4/IPv6) 규칙이 존재합니다. 현재 앱이 `127.0.0.1`에만 바인딩되어 직접 수신하지는 않으나 방화벽 차원 차단은 미적용 상태이며, 실제 외부망 접근 여부는 공유기 포트포워딩 포함 별도 확인이 필요합니다. 변경 배포 전 충돌 여부를 재확인합니다.

#### PM2 구성
- 프로세스명 `dsm-task-manager`, `fork_mode` 1개(`online`, `PORT=3002`, `HOSTNAME=127.0.0.1`)로 실행됩니다.
- 기존 서비스와 동일한 비root 운영자 계정(`ksh`)과 `pm2-ksh.service`(부팅 자동 시작, `enabled`/`active`)를 사용합니다.
- 현재 실행 중인 프로세스의 로그는 `DSM_LOGS/out-11.log`·`err-11.log`에 기록됩니다(저장소 `ecosystem.config.cjs` 템플릿은 `${logsDir}/dsm-task-manager-out.log`·`${logsDir}/dsm-task-manager-error.log` 지정).
- 기존 서비스와 `main` 클러스터는 별도 승인 전까지 변경하지 않습니다.

### 6.2 DB 구성
- 홈서버 `dsm` 클러스터(`127.0.0.1:5433`, `listen_addresses='127.0.0.1'`, `password_encryption=scram-sha-256`)에는 운영 DB `dsm_prod`만 생성되어 있으며(로컬 개발·테스트는 `dsm_dev`·`dsm_test` 분리), `DSM_DB_DATA` 권한은 `0700`(`postgres:postgres`)입니다.
- `dsm_prod`는 비슈퍼유저 단일 계정 `dsm_app`(`public` 스키마 `CREATE` 권한 보유)으로 `DATABASE_URL`과 `MIGRATION_DATABASE_URL`을 공용 사용합니다.
- 2026-12-31 읽기 전용 SSH 검수에서 적용 마이그레이션 2건(`20261229000000_init`, `20261229000001_task_constraints`)과 계정 8명(관리자 1·일반 7)을 확인했습니다.
- 같은 날 `sudo` 읽기 전용 검수에서 `pg_hba.conf`는 로컬 소켓(`local`, `peer`)과 루프백 TCP(`127.0.0.1/32`, `::1/128`, `scram-sha-256`)만 허용하고 외부 호스트 허용 규칙이 없음을 확인했습니다.

### 6.3 환경 설정
Node 22 LTS 및 패키지 버전·lockfile을 고정하고 실제 Prisma 호환성을 확인합니다. 서버 전용 환경변수 목록은 다음과 같습니다.

| 키 | 설명 |
| :-- | :-- |
| `DATABASE_URL` | 앱 런타임 DB 연결 문자열 (현재 운영에서는 `dsm_app` 단일 계정 사용) |
| `MIGRATION_DATABASE_URL` | 마이그레이션용 연결 문자열 (현재 운영에서는 `DATABASE_URL`과 동일한 `dsm_app` 계정 사용) |
| `AUTH_SECRET` | Auth.js 서명 비밀값 |
| `AUTH_URL` | 서비스 공개 URL (Origin 검증 기준) |
| `DISCORD_WEBHOOK_URL` | 공용 채널 웹훅 URL (앱 시작에는 선택값, 실제 전송에는 필요) |
| `SEED_ADMIN_PASSWORD`, `SEED_USER_PASSWORD` | seed 계정 초기 비밀번호 (초기 생성 후 런타임 환경에서 제거) |
| `PORT`, `HOSTNAME` | 앱 바인딩 (`3002`, `127.0.0.1`) |
| `DSM_LOGS_DIR` | `ecosystem.config.cjs` 로그 디렉터리 지정 (미설정 시 `./logs` 폴백) |

- 실제 비밀값은 Git·빌드 산출물·로그에서 제외합니다. 저장소에는 `.env.example`을 제공하지 않으므로 위 목록을 기준으로 환경 파일을 별도 준비하며, 운영 설정 파일은 앱 계정 또는 운영자만 읽도록 `0600` 권한을 적용합니다.
- **현재 운영 확인 상태(2026-12-31):** `DSM_APP/.env`는 `DSM_CONFIG/.env.production`(`0600`)으로 심볼릭 링크되어 있으며 `SEED_*` 키가 제거된 상태입니다. 런타임 `.env.production`에는 `MIGRATION_DATABASE_URL`과 코드 미사용 `APP_BASE_URL` 키가 존재합니다(비밀값 미기재).

### 6.4 배포 절차
1. 승인된 동일 커밋을 격리된 개발·테스트 환경에서 전체 자동화 테스트로 검증합니다.
2. 홈서버 `DSM_APP`에서 `npm ci`, Prisma generate, `.next` 정리 후 프로덕션 빌드를 수행합니다(타입 검사·린트는 1단계 격리 검증에서 수행). 운영 DB를 변경·초기화하는 자동 테스트는 실행하지 않습니다.
3. 운영 DB 백업 후 승인된 `prisma migrate deploy`, 최초 seed, PM2 단일 프로세스 시작 또는 재시작을 진행합니다.
4. Nginx 전용 server block에서 Host와 신뢰 가능한 프록시 헤더(외부에서 전달된 클라이언트 IP 헤더를 덮어쓰고 앱은 해당 프록시만 신뢰)를 설정하고, `proxy_read_timeout 30s` 및 변경 요청 자동 재전송 금지를 적용한 뒤 `nginx -t` 통과 후 reload합니다.
5. 기존 서비스 설정과 인증서는 임의로 변경하지 않습니다.
6. 배포 후 운영 환경 전용 수동 QA를 수행합니다.

> [!NOTE]
> **저장소 배포 스크립트 (`scripts/deploy.sh`) 범위**
> - 환경변수 또는 Git에서 제외된 `.env.deploy`를 사용해 접속 대상을 선택합니다.
>   - **필수 키:** `DEPLOY_USER`, `REMOTE_APP_DIR`, `REMOTE_NODE_BIN`, `PM2_APP_NAME`
>   - **호스트 선택 키:** `DEPLOY_HOST`, `DEPLOY_PORT`, `INTERNAL_HOST`, `INTERNAL_PORT`, `EXTERNAL_HOST`, `EXTERNAL_PORT`, `ENV_DEPLOY_FILE`
> - **자동 수행 작업:** rsync 동기화 → `npm ci`·Prisma generate·`.next` 정리·빌드 → DSM PM2 재기동(`DSM_LOGS_DIR` 미주입) → `pm2 save` → 로컬 HTTP 헤더 확인.
> - **별도 수동 처리 필요:** 테스트, DB 백업, 마이그레이션, 최초 seed 및 Nginx 변경은 이 스크립트가 수행하지 않으므로 위 배포 절차에 따라 별도로 처리합니다.

### 6.5 운영 확인
- 외부 HTTPS 접속, 관리자·일반 사용자 로그인 및 핵심 업무 흐름, Discord 전송, DB 재접속, 기존 하루 서비스의 정상 동작을 확인합니다.
- PM2 재시작 정책과 기존 부팅 자동 시작 설정을 확인합니다. **기존 PM2 전체 프로세스를 일괄 재시작하지 않습니다.**
- 별도 모니터링 플랫폼 없이 PM2·Nginx·PostgreSQL 로그와 상태 명령으로 확인합니다.

### 6.6 백업 및 복구
- **정기 백업 미구성:** `DSM_BACKUPS`에는 초기 마이그레이션 덤프(`dsm_dev_migration.sql`, `0600`) 1개만 존재하며, 사용자 `crontab -l`, `root` crontab(`no crontab for root`), `/etc/cron.*`, systemd timer 모두에 등록된 DSM 정기 백업 스케줄이 없음을 확인했습니다.
- **복원 원칙:** DB 복원 등 파괴적 작업은 사용자 승인 후 수행합니다.
- **로그 회전:** 시스템 기본 Nginx(14일)·PostgreSQL(10주) logrotate만 활성 상태이며, DSM 앱 로그는 `DSM_LOGS/out-11.log`·`err-11.log`에 직접 기록됩니다(`pm2-logrotate` 미구성).

### 6.7 장애 대응
- **앱 장애:** DSM 로그를 확인한 뒤 DSM 프로세스만 재시작합니다.
- **DB 장애:** DSM 클러스터 상태·디스크·접속을 확인한 뒤 복구합니다.
- **Discord 실패:** 업무 완료 상태를 그대로 유지합니다.
- **배포 실패:** DB 스키마 호환성을 먼저 확인한 뒤 이전 검증된 코드·빌드로 복귀합니다.
- **일반 원칙:** DB 복원 및 데이터 손실 가능성이 있는 작업은 사용자 승인 후 실행합니다. 기존 서비스에 영향이 발생하면 DSM 변경을 중단하고 해당 설정만 원복합니다.

### 6.8 인수인계
서버 경로·포트·환경변수 목록(비밀값 제외), 설치·배포·재시작·백업·복구·웹훅 교체 절차와 알려진 제약을 본 문서에 최신화합니다. 단일 홈서버 및 단일 앱 프로세스의 장애·재시작 시 **로그인 제한 초기화 및 알림 누락 가능성**에 유의해야 합니다.

#### 알려진 제약
| 제약 | 영향 |
| :-- | :-- |
| 로그인 실패 제한이 메모리 기반 | PM2 재시작 시 실패 기록 초기화, 다중 프로세스 미지원 |
| 완료 알림 재시도·이력 없음 | 커밋 직후 서버 중단 또는 Discord 장애 시 알림 누락 가능 |
| 동일 서버 백업 | 동일 서버 내 `DSM_BACKUPS`에 초기 마이그레이션 덤프만 존재하며 정기 백업 및 별도 저장소 복사 없음 |
| PostgreSQL 14 업스트림 지원 종료 | Ubuntu 패키지 보안 업데이트 여부에 의존 |

#### 웹훅 교체 절차
1. 대상 Discord 채널 설정 → 연동 → 웹후크에서 새 웹훅을 생성합니다.
2. 운영 설정 파일(`0600`)의 `DISCORD_WEBHOOK_URL`을 교체합니다.
3. `pm2 restart dsm-task-manager --update-env`로 DSM 프로세스만 재시작합니다.
4. 테스트 업무를 완료 처리해 전송을 확인한 뒤 기존 웹훅을 삭제합니다. 웹훅 URL은 Git·로그·문서에 기록하지 않습니다.

## 7. 외부 네트워크 포트 할당 정책

- 기존 Nginx의 외부 80/443 포트를 재사용하며 DSM 내부 앱·DB 포트는 외부에 개방하지 않습니다.
- 추가 홈서버 외부 네트워크 포트나 공유기 포트포워딩이 불가피한 경우에만 `3013`부터 미사용 포트를 순차 검토하고 사용자 승인 후 설정합니다.
- 내부 포트 `3002`와 `5433`은 이 외부 포트 할당 정책과 별개로 관리합니다.
- 2026-12-31 운영 포트를 `3100` → `3002`로 변경했습니다. 이후 변경 배포 전에는 `docs/agent_docs/system/PortList.md`로 충돌 여부를 확인하며, 최신화 시 `node docs/agent_docs/system/CurrentPortList.js`(원격 홈서버 읽기 전용 조회 후 로컬 `PortList.md` 갱신, 내부망 실행 시 `SERVER_SSH` 지정 가능)를 사용합니다.
