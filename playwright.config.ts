import { defineConfig, devices } from '@playwright/test';

const TEST_PORT = 3101;
const TEST_BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 30_000,
  use: {
    baseURL: TEST_BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `node -e "require('dotenv').config({path:'.env.test', override:true}); const {spawn}=require('child_process'); const p=spawn('npx',['next','start','-H','127.0.0.1','-p','${TEST_PORT}'],{stdio:'inherit',env:{...process.env,PORT:'${TEST_PORT}',HOSTNAME:'127.0.0.1',AUTH_URL:'${TEST_BASE_URL}'}}); p.on('exit',c=>process.exit(c??0));"`,
    url: `${TEST_BASE_URL}/login`,
    // 다른 앱/DB 설정으로 실행 중인 서버를 테스트 대상으로 재사용하지 않는다.
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
