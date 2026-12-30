# Server Setup (홈서버·DB 클러스터·환경변수·Nginx·PM2) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-infra.md §1~6.3·§7](../../human_docs/infra/dsm-task-manager-infra.md))
- 기존 홈서버: Ubuntu 22.04.5 LTS(x86_64), Node.js 22.22.0, PM2 6.0.14, PostgreSQL 14.25, Nginx + SSL, SSH.
- Docker 없이 직접 설치·기존 서비스 재사용. **기존 `main` 클러스터·서비스·PM2 프로세스는 별도 승인 전 변경 금지.**
- PostgreSQL 14 업스트림 지원 종료 → Ubuntu 패키지 보안 유지 여부 확인 필요.
- DSM 전용 `dsm` 클러스터는 최초 배포에 사용되며 기존 `main` 클러스터 제거는 별도 승인 범위다. 현재 운영 구성은 기존 배포 QA 기록을 기준으로 한다.
- 외부 포트 80/443 재사용, 내부 앱·DB 포트 외부 차단. 추가 외부 포트가 불가피할 때만 3013부터 순차 검토 + 사용자 승인.
- 공개 URL: `https://dsm-task.harooo.co.kr`. 내부 포트: Next.js `127.0.0.1:3100` (PM2/Nginx 설정), PostgreSQL `dsm` `127.0.0.1:5433` (기존 배포 QA 기록).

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
├── DSM_BACKUPS (backups)/             # pg_dump 백업 (0600)
├── DSM_LOGS (logs)/                   # 과제 서비스 로그 (7일 보관)
└── DSM_CONFIG (config)/               # 운영 환경변수 파일 (0600)
```

### 🛠️ 개발 단계
1. **배포 전 확인 (읽기 전용):**
   - `node docs/agent_docs/system/CurrentPortList.js`로 3100/5433 사용 현황 및 DSM 외 서비스와의 충돌 여부를 재확인.
   - 기존 `main` 클러스터 의존성·백업 필요 여부, Ubuntu PostgreSQL 14 보안 유지 여부, SSL 인증서 적용 범위, DNS 서브도메인 확인.
2. **PostgreSQL `dsm` 클러스터 구성 (사용자 승인 후 실행):**
   - `DSM_DB_DATA` 권한 `0700`, PostgreSQL 서비스 계정 소유, 상위 경로 최소 접근.
   - `postgresql.conf`: `listen_addresses = '127.0.0.1'`, `port = 5433`.
   - `pg_hba.conf`: 로컬 접속 + `scram-sha-256`만 허용.
   - DB 분리: 로컬 개발/테스트는 `dsm_dev`, `dsm_test`. 홈서버에는 `dsm_prod`만 생성(필요 시 격리 테스트 DB).
   - 계정 분리: 앱 런타임 계정(`dsm_prod` CRUD만), 마이그레이션 계정(해당 스키마 DDL만).
3. **환경변수 목록 (저장소에 `.env.example` 파일은 제공하지 않음, 실제 값은 로컬/운영 환경에 별도 설정):**
   - `DATABASE_URL` (앱 CRUD 계정)
   - `MIGRATION_DATABASE_URL` (마이그레이션 DDL 계정)
   - `AUTH_SECRET` (랜덤 시크릿)
   - `AUTH_URL` (공개 HTTPS URL — Origin 검증·Secure 쿠키 기준)
   - `DISCORD_WEBHOOK_URL` (공용 채널 웹훅, 앱 시작에는 선택값이며 알림 전송에는 필요)
   - `SEED_ADMIN_PASSWORD`, `SEED_USER_PASSWORD` (초기 seed 후 런타임 환경에서 제거)
   - `PORT=3100`, `HOSTNAME=127.0.0.1`
   - 운영 설정 파일은 `chmod 600` (앱 계정 또는 운영자만 읽기).
4. **PM2 (`ecosystem.config.cjs`):** `name: 'dsm-task-manager'`, `exec_mode: 'fork'`, `instances: 1`, 비root 전용 앱 계정, `PORT`/`HOSTNAME` 바인딩, 로그 경로 `DSM_LOGS`. `pm2 restart all` 절대 금지.
5. **Nginx 템플릿 (`infra/nginx/dsm-task-manager.conf`):**
   - HTTP 80 → HTTPS 443 리다이렉트.
   - `proxy_pass http://127.0.0.1:3100;`
   - `proxy_set_header Host $host;`
   - `proxy_set_header X-Real-IP $remote_addr;` (외부 전달값 덮어쓰기 → 앱 `client-ip.ts` 신뢰 근거)
   - `proxy_set_header X-Forwarded-Proto $scheme;`
   - `proxy_read_timeout 30s;`
   - `proxy_next_upstream off;` (변경 요청 자동 재전송 금지)
   - 적용 전 반드시 `nginx -t` 통과 후 `reload`. 기존 server block·인증서 임의 변경 금지.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** 홈서버 직접 설치 + PM2 + 기존 Nginx/SSL + PostgreSQL 14. Docker·Kubernetes·별도 모니터링 플랫폼 도입 금지.
- **[하드코딩 금지]:** 실제 홈서버 물리 경로·비밀번호·웹훅 URL·미확정 운영 설정은 저장소·문서에 하드코딩하지 않는다.
- `main` 클러스터 제거·방화벽 변경·실제 서버 변경은 **별도 사용자 승인 후** 수행.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **M03(수동):** 외부 HTTPS 접속, `Secure`·`HttpOnly`·`SameSite` 쿠키 속성, 3100/5433 외부 차단, `X-Real-IP` 덮어쓰기 동작, 기존 하루 서비스 정상 동작, DSM 프로세스만 재시작 후 데이터 영속성.
- **M04(수동):** 운영·테스트 DB 분리, 앱/마이그레이션 계정 권한 분리(앱 계정 DDL 거부 확인), 운영 설정 파일 `0600`, 로그에 비밀값 미노출.

