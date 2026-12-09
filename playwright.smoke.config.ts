import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/smoke',
  retries: 1,
  workers: 1,
  timeout: 30000,
  use: {
    baseURL: process.env.STAGING_DEPLOYMENT_URL,
    trace: 'off',
    ...devices['Desktop Chrome'],
    extraHTTPHeaders: process.env.VERCEL_AUTOMATION_BYPASS_SECRET
      ? { 'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET } : {},
  },
});
