import { expect, test } from '@playwright/test';
import { dialog, onboard } from './helpers';

test('data survives a browser restart', async ({ page, browser }) => {
  await onboard(page);
  await page.getByRole('button', { name: /check-in/i }).first().click();
  await dialog(page).getByLabel('Weight', { exact: true }).fill('78.6');
  await dialog(page).getByRole('button', { name: 'Save now' }).click();
  await expect(dialog(page)).toHaveCount(0);

  // Simulate closing the browser: persist storage (incl. IndexedDB), then open a fresh context.
  const state = await page.context().storageState({ indexedDB: true });
  await page.context().close();
  const ctx = await browser.newContext({ storageState: state, baseURL: 'http://localhost:4173' });
  const p2 = await ctx.newPage();
  await p2.goto('/progress');
  await expect(p2.getByText('78.6 kg').first()).toBeVisible();
  await ctx.close();
});
