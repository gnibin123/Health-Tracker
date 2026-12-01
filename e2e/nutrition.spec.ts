import { expect, test } from '@playwright/test';
import { dialog, onboard } from './helpers';

test('meal logging and totals are never double counted', async ({ page }) => {
  await onboard(page);
  await page.goto('/nutrition');
  await page.getByRole('radio', { name: /Meals/ }).click();
  await page.getByRole('button', { name: 'Add food' }).click();
  const d = dialog(page);
  await d.getByRole('radio', { name: 'Lunch' }).click();
  await d.getByLabel('Food', { exact: true }).fill('Rice bowl');
  await d.getByLabel('kcal').fill('600');
  await d.getByLabel('Protein').fill('20');
  await d.locator('button', { hasText: 'Add food' }).last().click();
  await expect(page.getByText('Rice bowl added to Lunch')).toBeVisible();
  await d.getByRole('button', { name: /Whey protein/ }).click();
  await d.getByRole('button', { name: 'Done' }).click();

  const macros = page.getByRole('region', { name: 'Macros' }).or(page.locator('section[aria-labelledby="macros-h"]'));
  await expect(macros).toContainText('720');
  await expect(macros).toContainText('From 2 meal entries');

  await page.getByRole('radio', { name: 'Daily totals' }).click();
  await page.getByRole('textbox', { name: 'Calories' }).fill('2000');
  await page.getByRole('button', { name: 'Save totals' }).click();
  await expect(macros).toContainText('2,000');
  await expect(macros).not.toContainText('2,720');
  await page.getByRole('radio', { name: /Meals/ }).click();
  await expect(macros).toContainText('720');
});

test('activities can be logged and edited in place', async ({ page }) => {
  await onboard(page);
  await page.goto('/activity');
  await page.getByRole('button', { name: 'Log activity' }).first().click();
  const d = dialog(page);
  await d.getByRole('combobox', { name: 'Activity' }).selectOption('badminton');
  await d.getByRole('textbox', { name: 'Duration' }).fill('45');
  await d.getByRole('button', { name: 'Save activity' }).click();
  await expect(page.getByText('Badminton logged')).toBeVisible();
  await page.getByRole('button', { name: 'Edit activity' }).click();
  await expect(d.getByRole('textbox', { name: 'Duration' })).toHaveValue('45');
  await d.getByRole('textbox', { name: 'Duration' }).fill('60');
  await d.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('60 min')).toBeVisible();
  await expect(page.getByText('45 min')).toHaveCount(0);
});
