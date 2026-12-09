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
  },
});
