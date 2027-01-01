# Server Setup (홈서버·DB 클러스터·환경변수·Nginx·PM2) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-infra.md §1~6.3·§7](../../human_docs/infra/dsm-task-manager-infra.md))
- 기존 홈서버: Ubuntu 22.04.5 LTS(x86_64), Node.js 22.22.0, PM2 6.0.14, PostgreSQL 14.25, Nginx + SSL, SSH.
- Docker 없이 직접 설치·기존 서비스 재사용. **기존 `main` 클러스터·서비스·PM2 프로세스는 별도 승인 전 변경 금지.**
- PostgreSQL 14 업스트림 지원 종료 → Ubuntu 패키지 보안 유지 여부 확인 필요.
- DSM 전용 `dsm` 클러스터는 최초 배포에 사용되며 기존 `main` 클러스터 제거는 별도 승인 범위다. 2026-12-31 읽기 전용 SSH 검수에서 `dsm`(5433)과 `main`(5432) 클러스터가 병행 `online` 상태임을 확인했다.
- 외부 포트 80/443 재사용, 내부 앱·DB 포트 외부 차단. 추가 외부 포트가 불가피할 때만 3013부터 순차 검토 + 사용자 승인.
- 공개 URL: `https://dsm-task.harooo.co.kr`. 내부 포트: Next.js `127.0.0.1:3002` (PM2/Nginx 설정 및 2026-12-31 읽기 전용 SSH 검수 확인), PostgreSQL `dsm` `127.0.0.1:5433` (2026-12-31 읽기 전용 SSH 검수 확인).

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
기존 하루 서비스를 건드리지 않고 DSM 전용 디렉터리·PostgreSQL 클러스터·환경 설정·Nginx server block·PM2 단일 프로세스 설정 템플릿을 구성한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
(저장소 내 템플릿 — 비밀값 절대 포함 금지)
ecosystem.config.cjs                   # PM2 설정 (name: 'dsm-task-manager', exec_mode: 'fork', instances: 1)
infra/nginx/dsm-task-manager.conf      # Nginx server block 템플릿 (TBD 자리표시는 적용 시 운영 도메인·인증서로 교체)

(홈서버 논리 디렉터리 — 경로 식별자로 관리)
DSM_ROOT (dsm-task-manager)/
├── DSM_APP (app)/                     # Next.js 소스 및 빌드
├── DSM_DB_DATA (database)/            # PostgreSQL dsm 클러스터 데이터 (postgres 소유, 0700)
├── DSM_BACKUPS (backups)/             # pg_dump 백업 (파일 0600, 디렉터리 0755)
├── DSM_LOGS (logs)/                   # 과제 서비스 로그
└── DSM_CONFIG (config)/               # 운영 환경변수 파일 (0600)
```

### 🛠️ 개발 단계
1. **배포 전 확인:**
   - `docs/agent_docs/system/PortList.md`로 3002/5433 사용 현황 및 DSM 외 서비스와의 충돌 여부를 확인한다(최신화 시 실행하는 `node docs/agent_docs/system/CurrentPortList.js`는 원격 홈서버를 읽기 전용으로 조회하되 로컬 `docs/agent_docs/system/PortList.md` 파일을 갱신한다).
   - 기존 `main` 클러스터 의존성·백업 필요 여부, Ubuntu PostgreSQL 14 보안 유지 여부, SSL 인증서 적용 범위, DNS 서브도메인 확인.
2. **PostgreSQL `dsm` 클러스터 구성 (사용자 승인 후 실행):**
   - `DSM_DB_DATA` 권한 `0700`, PostgreSQL 서비스 계정(`postgres:postgres`) 소유.
   - `listen_addresses = '127.0.0.1'`, `port = 5433`, `password_encryption = scram-sha-256`.
   - DB 분리: 로컬 개발/테스트는 `dsm_dev`, `dsm_test`. 홈서버에는 `dsm_prod`만 생성.
   - **실제 운영 확인 상태(2026-12-31 읽기 전용 SSH·`sudo` 검수):** `127.0.0.1:5433`, `listen_addresses='127.0.0.1'`, `password_encryption=scram-sha-256`, `dsm_prod`만 생성, `DSM_DB_DATA` `0700`, `postgresql-14` `14.25-0ubuntu0.22.04.2`(`jammy-security/main`) 최신 패키지 적용, 적용 마이그레이션 2건(`20261229000000_init`, `20261229000001_task_constraints`) 및 계정 8명(관리자 1·일반 7) 확인. 현재 운영 DB는 단일 비슈퍼유저 계정 `dsm_app`(`public` `CREATE` 권한 보유)으로 `DATABASE_URL`과 `MIGRATION_DATABASE_URL`을 공용 사용한다. `pg_hba.conf`는 로컬 소켓(`local`, `peer`)과 루프백 TCP(`127.0.0.1/32`, `::1/128`, `scram-sha-256`)만 허용하며 외부 호스트 허용 규칙이 없음을 확인했다.
3. **환경변수 목록 (저장소에 `.env.example` 파일은 제공하지 않음, 실제 값은 로컬/운영 환경에 별도 설정):**
   - `DATABASE_URL` (현재 운영에서는 `dsm_app` 단일 계정 사용)
   - `MIGRATION_DATABASE_URL` (현재 운영에서는 `DATABASE_URL`과 동일한 `dsm_app` 계정 사용)
   - `AUTH_SECRET` (랜덤 시크릿)
   - `AUTH_URL` (공개 HTTPS URL — Origin 검증·Secure 쿠키 기준)
   - `DISCORD_WEBHOOK_URL` (공용 채널 웹훅, 앱 시작에는 선택값이며 알림 전송에는 필요)
   - `SEED_ADMIN_PASSWORD`, `SEED_USER_PASSWORD` (초기 seed 후 런타임 환경에서 제거)
   - `PORT=3002`, `HOSTNAME=127.0.0.1`
   - `DSM_LOGS_DIR` (`ecosystem.config.cjs` 로그 디렉터리 지정, 미설정 시 `./logs` 폴백)
   - 운영 설정 파일은 `chmod 600` (앱 계정 또는 운영자만 읽기).
   - **실제 운영 확인 상태(2026-12-31):** `DSM_APP/.env` → `DSM_CONFIG/.env.production`(`0600`) 심볼릭 링크 구성, `SEED_*` 키 제거 확인. 런타임 `.env.production`에 `MIGRATION_DATABASE_URL` 및 코드 미사용 `APP_BASE_URL` 키 존재(비밀값 미기재).
4. **PM2 (`ecosystem.config.cjs`):** `name: 'dsm-task-manager'`, `exec_mode: 'fork'`, `instances: 1`, 비root 계정, `PORT`/`HOSTNAME` 바인딩, 로그 경로 `DSM_LOGS`. `pm2 restart all` 절대 금지.
   - **실제 운영 확인 상태(2026-12-31):** 기존 서비스와 동일한 비root 운영자 계정(`ksh`)과 `pm2-ksh.service`(부팅 자동 시작, `enabled`/`active`)로 실행한다. 저장소 `ecosystem.config.cjs`는 `dsm-task-manager-out.log`·`dsm-task-manager-error.log`를 지정하나 현재 실행 중 프로세스는 `DSM_LOGS/out-11.log`·`err-11.log`를 사용 중이며, 시스템 기본 Nginx/PostgreSQL logrotate만 활성 상태다(`pm2-logrotate` 미구성).
5. **Nginx 템플릿 (`infra/nginx/dsm-task-manager.conf`):**
   - HTTP 80 → HTTPS 443 리다이렉트.
   - `proxy_pass http://127.0.0.1:3002;`
   - `proxy_set_header Host $host;`
   - `proxy_set_header X-Real-IP $remote_addr;` (외부 전달값 덮어쓰기 → 앱 `client-ip.ts` 신뢰 근거)
   - `proxy_set_header X-Forwarded-Proto $scheme;`
   - `proxy_read_timeout 30s;`
   - `proxy_next_upstream off;` (변경 요청 자동 재전송 금지)
   - 적용 전 반드시 `nginx -t` 통과 후 `reload`. 기존 server block·인증서 임의 변경 금지.
   - **실제 운영 확인 상태(2026-12-31):** 활성 설정(`/etc/nginx/sites-enabled/dsm-task-manager`)은 Certbot SSL 관리(`listen 443 ssl;`, HTTP 80 → 301 HTTPS, `proxy_pass http://127.0.0.1:3002`, `Host`/`X-Real-IP`/`X-Forwarded-Proto`, `proxy_read_timeout 30s`, `proxy_next_upstream off`), `sudo nginx -t` 통과(`syntax is ok`, `test is successful`), 외부 HTTPS `HTTP/2 200` 확인. `sudo ufw status verbose` 결과 `5433/tcp`는 기본 incoming `deny`로 차단 중이며, `3002/tcp` 및 `3000:3100/tcp`는 `ALLOW IN Anywhere`(IPv4/IPv6) 규칙이 존재한다(앱은 `127.0.0.1:3002` 루프백 바인딩). 저장소 템플릿의 `proxy_http_version 1.1` 및 블록 내 `http2` 지시어는 운영 블록에 미기재.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** 홈서버 직접 설치 + PM2 + 기존 Nginx/SSL + PostgreSQL 14. Docker·Kubernetes·별도 모니터링 플랫폼 도입 금지.
- **[하드코딩 금지]:** 실제 홈서버 물리 경로·비밀번호·웹훅 URL·미확정 운영 설정은 저장소·문서에 하드코딩하지 않는다.
- `main` 클러스터 제거·방화벽 변경·실제 서버 변경은 **별도 사용자 승인 후** 수행.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **M03(수동):** 외부 HTTPS 접속, `Secure`·`HttpOnly`·`SameSite` 쿠키 속성, 3002/5433 외부 차단, `X-Real-IP` 덮어쓰기 동작, 기존 하루 서비스 정상 동작, DSM 프로세스만 재시작 후 데이터 영속성.
- **M04(수동):** 운영·테스트 DB 분리, 앱/마이그레이션 계정 권한 분리(앱 계정 DDL 거부 확인), 운영 설정 파일 `0600`, 로그에 비밀값 미노출.

