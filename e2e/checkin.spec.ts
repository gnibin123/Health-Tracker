import { expect, test } from '@playwright/test';
import { dialog, onboard } from './helpers';

test('onboarding offers editable suggestions and can be skipped', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Age')).toHaveValue('30');
  await page.getByLabel('Age').fill('34');
  await page.getByLabel('Age').fill('7');
  await expect(page.getByText('Must be at least 13')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
  await page.getByLabel('Age').fill('34');
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Good|Late/);
});

test('quick check-in saves partial data, survives reload, and keeps missing values empty', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: /check-in/i }).first().click();
  const d = dialog(page);
  await d.getByLabel('Weight', { exact: true }).fill('80.4');
  await d.getByRole('button', { name: /2\. Nutrition/ }).click();
  await d.getByLabel('Calories').fill('1640');
  await d.getByLabel('Protein').fill('110');
  await d.getByRole('button', { name: /3\. Lifestyle/ }).click();
  await d.getByRole('textbox', { name: 'Steps' }).fill('0');
  await expect(d.getByText('Unsaved changes')).toBeVisible();
  await d.getByRole('button', { name: 'Save check-in' }).click();
  await expect(page.getByText('Check-in saved')).toBeVisible();

  await page.reload();
  const metrics = page.getByRole('region', { name: 'Today’s metrics' });
  await expect(metrics.getByText('80.4').first()).toBeVisible();
  await expect(metrics.getByText('110')).toBeVisible();
  // Steps logged as zero shows 0, sleep never logged shows a dash (not zero).
  await expect(metrics.getByRole('link', { name: /Steps/ })).toContainText('0');
  await expect(metrics.getByRole('button', { name: 'Add sleep' })).toContainText('—');
  // Coach uses real data: 1640 is within 10% of 1850? No (1665 needed) → remaining guidance.
  await expect(page.getByText(/kcal and 30 g protein left|still need 30 g protein/)).toBeVisible();
});

test('draft is restored after closing the sheet without saving', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: /check-in/i }).first().click();
  await dialog(page).getByLabel('Weight', { exact: true }).fill('79.9');
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: /check-in/i }).first().click();
  await expect(dialog(page).getByText('Unsaved draft restored')).toBeVisible();
  await expect(dialog(page).getByLabel('Weight', { exact: true })).toHaveValue('79.9');
});

test('logs a past date without creating duplicates, and edits it', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: /check-in/i }).first().click();
  const d = dialog(page);
  await d.getByRole('button', { name: 'Previous day' }).click();
  await expect(d.getByText('Yesterday')).toBeVisible();
  await d.getByLabel('Weight', { exact: true }).fill('81.2');
  await d.getByRole('button', { name: 'Save now' }).click();
  await expect(page.getByText('Check-in saved')).toBeVisible();
  // Re-open from Today (which always opens today) and step back to yesterday.
  await page.getByRole('button', { name: /check-in/i }).first().click();
  await d.getByRole('button', { name: 'Previous day' }).click();
  await expect(d.getByText('Yesterday')).toBeVisible();
  await expect(d.getByLabel('Weight', { exact: true })).toHaveValue('81.2');
  await d.getByLabel('Weight', { exact: true }).fill('81.0');
  await d.getByRole('button', { name: 'Save now' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.goto('/progress');
  await expect(page.getByText('81.0 kg').first()).toBeVisible();
  await expect(page.getByText('81.2 kg')).toHaveCount(0);
});

test('undo restores a deleted weigh-in', async ({ page }) => {
  await onboard(page);
  await page.goto('/progress');
  await page.getByRole('button', { name: /Delete weigh-in/ }).first().click();
  await expect(page.getByText('No weigh-ins yet')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Recent weigh-ins')).toBeVisible();
});
