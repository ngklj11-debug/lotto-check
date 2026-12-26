import { defineConfig, devices } from '@playwright/test';

// 배포본(dist)을 그대로 띄워 검사한다. 먼저 npm run build 를 실행한다.
// 축소판(headless shell)은 알림을 지원하지 않으므로 전체 Chromium을 쓴다.
const launchOptions = process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: 'chromium' };

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 2,
  timeout: 60_000,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4173/lotto-check/', locale: 'ko-KR', timezoneId: 'Asia/Seoul', screenshot: 'only-on-failure', launchOptions },
  webServer: { command: 'npm run preview', url: 'http://localhost:4173/lotto-check/', reuseExistingServer: !process.env.CI },
  projects: [{ name: 'mobile', use: { ...devices['Pixel 7'], launchOptions } }],
});
