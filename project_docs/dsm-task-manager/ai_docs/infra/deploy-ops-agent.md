# Deploy & Ops (배포·운영 확인·백업·장애 대응·인수인계) Agent Reference

## 📝 1. 연동 기획 명세 ([dsm-task-manager-infra.md §6.4~6.8](../../human_docs/infra/dsm-task-manager-infra.md))
- 승인된 동일 커밋을 격리된 개발·테스트 환경에서 전체 자동화 테스트로 검증한 뒤 배포한다.
- 홈서버에서는 운영 DB 변경·초기화 자동 테스트를 실행하지 않는다.
- 배포 후 운영 환경 전용 수동 QA(M01~M04)를 수행한다.
- **기존 PM2 전체 프로세스 재시작 금지**, DB 복원·데이터 손실 가능 작업은 사용자 승인 후 실행.
- 인수인계 문서에 단일 홈서버·단일 프로세스의 한계(로그인 제한 초기화, 알림 누락 가능성)와 웹훅 교체 절차를 유지한다.

## 🤖 2. AI 개발 지침 및 설계 구조
### 🎯 목적
안전하고 재현 가능한 배포·백업·복구·장애 대응 절차와 인수인계 체크리스트를 제공한다.

### 📦 패키지 및 타깃 클래스 경로 구조
```text
project_docs/dsm-task-manager/human_docs/infra/dsm-task-manager-infra.md   # 인수인계 SSOT
scripts/deploy.sh                                                         # rsync·빌드·PM2 단독 재기동·로컬 헬스체크 스크립트
```

### 🛠️ 개발 단계
1. **배포 절차 (순서 고정):**
   1) 격리 환경에서 동일 커밋 전체 검증: [test-spec §2.2](../testing/test-spec.md)의 완료 게이트(단위·통합, 정적 검사, 최신 빌드, E2E 순)를 적용한다. 동일 커밋 검증 근거 및 환경 차이는 해당 규칙에 따라 확인한다.
   2) 홈서버 `DSM_APP`에서 `npm ci --no-audit --no-fund`, `npx prisma generate`, `.next` 정리 후 `npm run build`(타입 검사·린트는 1단계 격리 검증에서 수행).
   3) **배포 직전 운영 DB 백업** (`pg_dump -Fc`, `chmod 600`, 용량/종료 코드 확인).
   4) 사용자 승인 후 `MIGRATION_DATABASE_URL`로 `npx prisma migrate deploy`.
   5) 최초 배포 시에만 seed 실행 (`SEED_ADMIN_PASSWORD`, `SEED_USER_PASSWORD` 주입 → 완료 후 런타임 env에서 제거).
   6) `pm2 startOrReload ecosystem.config.cjs --only dsm-task-manager --update-env` (기존 서비스 무영향).
   7) Nginx 변경 시 `nginx -t` 통과 후 `sudo systemctl reload nginx`.
   8) 운영 수동 QA 수행 및 기록.
   - 저장소 `scripts/deploy.sh`는 `.env.deploy` 또는 환경변수(필수 키: `DEPLOY_USER`, `REMOTE_APP_DIR`, `REMOTE_NODE_BIN`, `PM2_APP_NAME` / 호스트 선택 키: `DEPLOY_HOST`, `DEPLOY_PORT`, `INTERNAL_HOST`, `INTERNAL_PORT`, `EXTERNAL_HOST`, `EXTERNAL_PORT`, `ENV_DEPLOY_FILE`) 접속 정보로 rsync 동기화 → `npm ci --no-audit --no-fund` → `npx prisma generate` → `rm -rf .next`·`npm run build` → `pm2 startOrReload ecosystem.config.cjs --only "$PM2_APP_NAME" --update-env`(`DSM_LOGS_DIR` 미주입)·`pm2 save` → `http://127.0.0.1:3002/login` 헤더 확인을 수행한다. 테스트·DB 백업·마이그레이션·최초 seed·Nginx 변경은 별도 수동 수행한다.
2. **운영 확인 (별도 모니터링 도구 미도입):**
   - 외부 HTTPS 접속, 관리자·일반 로그인 및 핵심 흐름, Discord 전송, DB 재접속, **기존 하루 서비스 정상 동작** 확인.
   - `pm2 status dsm-task-manager`, `pm2 logs dsm-task-manager --lines 50`, Nginx·PostgreSQL 로그/상태 확인.
   - PM2 재시작 정책 및 부팅 자동 시작 설정 확인.
3. **백업 및 복구:**
   - 정기 백업 자동화는 미구성 상태다. `DSM_BACKUPS`에는 초기 마이그레이션 덤프(`dsm_dev_migration.sql`, `0600`) 1개만 존재하며, 사용자 `crontab -l`, `root` crontab(`no crontab for root`), `/etc/cron.*` 및 systemd timer 모두에 등록된 DSM 정기 백업 스케줄이 없다.
   - DB 복원 등 파괴적 작업은 사용자 승인 후 수행한다.
   - 로그 회전은 시스템 기본 Nginx(14일)·PostgreSQL(10주) logrotate만 활성 상태다(`pm2-logrotate` 미구성).
4. **장애 대응 매트릭스:**

| 상황 | 조치 |
| :-- | :-- |
| 앱 장애 | DSM 로그 확인 → `pm2 restart dsm-task-manager` (단독) |
| DB 장애 | `dsm` 클러스터 상태·디스크·접속 확인 후 복구 |
| Discord 실패 | 업무 완료 상태 유지, 웹훅·네트워크 확인 후 필요 시 교체 |
| 배포 실패 | DB 스키마 호환성 확인 후 이전 검증 빌드 복귀 |
| 기존 서비스 영향 | DSM 변경 즉시 중단 + DSM 설정만 원복 |
| DB 복원 | **사용자 승인 후** 실행 |

5. **웹훅 교체 절차:** Discord 새 웹훅 생성 → `DSM_CONFIG` env 파일(`0600`) 교체 → `pm2 restart dsm-task-manager --update-env` → 테스트 완료로 확인 → 기존 웹훅 삭제.

## 🚨 3. 철벽 코드 컨벤션 및 제약 조건
- **[300줄 분리 규칙]:** 단일 파일 300줄 초과 금지.
- **[플랫폼 락]:** GitHub Actions·Git Hook·Docker·APM/모니터링 플랫폼 미도입(이번 과제 범위 밖).
- **[하드코딩 금지]:** 비밀값·웹훅 URL은 명령 예시·로그·문서에 평문 기재 금지.
- 커밋·푸시·배포는 사용자가 명시적으로 요청할 때만 수행.

## 🧪 4. 필수 테스트 케이스 및 검증 시나리오
- **M01:** PC·모바일 기본 화면, 키보드 탐색·모달 포커스/스크롤 복원, 로딩/빈/오류 메시지, 재배정 안내.
- **M02:** 실제 테스트 Discord 채널 완료 알림 내용·중복 방지·웹훅 교체 절차.
- **M03:** 외부 HTTPS, 쿠키 보안 속성, 내부 포트 외부 차단, 기존 하루 서비스 정상 동작, DSM만 재시작 후 데이터 영속성.
- **M04:** 테스트 DB 백업 복원(`pg_restore`), 제출용·자동화 테스트 계정 및 운영 DB 분리, 운영 계정 권한 분리·`0600` 파일 권한·로그 마스킹, 배포·복구 절차. (기존 서비스 장애 유발 시험 금지.)
- 결과는 `test-spec.md §7` 형식으로 ID·실행 환경·결과(PASS/FAIL/BLOCKED)·근거 기록.

