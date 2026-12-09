import { test, expect } from '@playwright/test';

test.beforeAll(() => {
  const target = process.env.STAGING_DEPLOYMENT_URL;
  if (!target || new URL(target).protocol !== 'https:' || !new URL(target).hostname.endsWith('.vercel.app')) {
    throw new Error('Read-only staging smoke requires an explicit HTTPS Vercel deployment URL.');
  }
});

test('login renders without an application error', async ({ page }) => {
  const response = await page.goto('/auth/login');
  expect(response?.status()).toBe(200);
  await expect(page.getByText('Welcome back')).toBeVisible();
  await expect(page.getByLabel('Email')).toBeVisible();
});

test('anonymous dashboard is protected', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/auth\/login/);
});
