#!/usr/bin/env bash
set -euo pipefail

# DSM Task Manager 홈서버 배포 스크립트 (내부/외부 자동 감지)
# 접속 정보는 .env.deploy(Git 미포함) 또는 환경변수로 주입합니다.
# 사용법: ./scripts/deploy.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_DEPLOY_FILE="${ENV_DEPLOY_FILE:-${REPO_ROOT}/.env.deploy}"

if [[ -f "${ENV_DEPLOY_FILE}" ]]; then
  set -a
  # shellcheck source=/dev/null
  source "${ENV_DEPLOY_FILE}"
  set +a
fi

: "${DEPLOY_USER:?DEPLOY_USER 환경변수가 필요합니다 (.env.deploy 확인)}"
: "${REMOTE_APP_DIR:?REMOTE_APP_DIR 환경변수가 필요합니다 (.env.deploy 확인)}"
: "${REMOTE_NODE_BIN:?REMOTE_NODE_BIN 환경변수가 필요합니다 (.env.deploy 확인)}"
: "${PM2_APP_NAME:?PM2_APP_NAME 환경변수가 필요합니다 (.env.deploy 확인)}"

if [[ -n "${DEPLOY_HOST:-}" ]]; then
  TARGET_HOST="${DEPLOY_HOST}"
  TARGET_PORT="${DEPLOY_PORT:-22}"
  echo "지정된 호스트로 배포합니다: ${DEPLOY_USER}@${TARGET_HOST}:${TARGET_PORT}"
elif [[ -n "${INTERNAL_HOST:-}" ]] && ssh -o BatchMode=yes -o ConnectTimeout=2 -p "${INTERNAL_PORT:-22}" "${DEPLOY_USER}@${INTERNAL_HOST}" true 2>/dev/null; then
  TARGET_HOST="${INTERNAL_HOST}"
  TARGET_PORT="${INTERNAL_PORT:-22}"
  echo "내부 네트워크 감지 → ${DEPLOY_USER}@${TARGET_HOST}:${TARGET_PORT}"
elif [[ -n "${EXTERNAL_HOST:-}" ]] && ssh -o BatchMode=yes -o ConnectTimeout=4 -p "${EXTERNAL_PORT:-22}" "${DEPLOY_USER}@${EXTERNAL_HOST}" true 2>/dev/null; then
  TARGET_HOST="${EXTERNAL_HOST}"
  TARGET_PORT="${EXTERNAL_PORT:-22}"
  echo "외부 네트워크 감지 → ${DEPLOY_USER}@${TARGET_HOST}:${TARGET_PORT}"
else
  echo "오류: 접속 가능한 호스트가 없습니다. .env.deploy의 INTERNAL_HOST/EXTERNAL_HOST 설정과 네트워크를 확인하세요." >&2
  exit 1
fi

echo "1/3 소스 동기화 중..."
rsync -az --delete \
  --exclude 'node_modules' \
  --exclude '.next' \
  --exclude '.git' \
  --exclude '.env' \
  --exclude '.env.*' \
  --exclude 'test-results' \
  --exclude 'playwright-report' \
  --exclude 'docs' \
  --exclude '.antigravity' \
  -e "ssh -p ${TARGET_PORT}" \
  "${REPO_ROOT}/" "${DEPLOY_USER}@${TARGET_HOST}:${REMOTE_APP_DIR}/"

echo "2/3 홈서버 의존성 설치·빌드·PM2 재기동 중..."
ssh -p "${TARGET_PORT}" "${DEPLOY_USER}@${TARGET_HOST}" bash -s <<EOF
set -euo pipefail
export PATH="${REMOTE_NODE_BIN}:\$PATH"
cd "${REMOTE_APP_DIR}"

npm ci --no-audit --no-fund
npx prisma generate
rm -rf .next
npm run build
pm2 startOrReload ecosystem.config.cjs --only "${PM2_APP_NAME}" --update-env
pm2 save
EOF

echo "3/3 로컬 헬스체크 확인 중..."
ssh -p "${TARGET_PORT}" "${DEPLOY_USER}@${TARGET_HOST}" "curl -sI http://127.0.0.1:3002/login | head -n 1"
echo "배포 완료!"
