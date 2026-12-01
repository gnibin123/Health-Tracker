import { expect, type Page } from '@playwright/test';

export async function onboard(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Start tracking' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Good|Late/);
}

export async function loadSample(page: Page) {
  await page.goto('/data');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('Sample data loaded')).toBeVisible();
}

export const dialog = (page: Page) => page.locator('dialog[open]');
