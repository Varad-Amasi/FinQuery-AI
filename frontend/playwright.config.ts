import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  testMatch: process.env.RECORD_DEMO ? '**/demo.spec.ts' : '**/flows.spec.ts',
  workers: 1,
  timeout: 80000,
  expect: { timeout: 20000 },
  use: {
    baseURL: 'http://127.0.0.1:8092',
    channel: process.env.PLAYWRIGHT_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chromium'),
    viewport: { width: 1440, height: 950 },
  },
  webServer: {
    command: '..\\.venv\\Scripts\\python.exe ..\\tests\\serve.py',
    url: 'http://127.0.0.1:8092/api/health',
    timeout: 120000,
  },
});
