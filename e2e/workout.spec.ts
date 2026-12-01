import { expect, test } from '@playwright/test';
import { onboard } from './helpers';

test('logs a workout from a template, recovers after refresh, finishes, and edits it later', async ({ page }) => {
  await onboard(page);
  await page.goto('/train?start=1');
  await page.getByRole('combobox', { name: 'Template' }).selectOption({ label: 'Legs' });
  await page.getByRole('button', { name: /Start workout|Log this session/ }).click();
  await expect(page.getByRole('textbox', { name: 'Workout name' })).toHaveValue('Legs');

  const squat = page.getByRole('article', { name: 'Back squat' });
  await squat.getByLabel('Set 1 weight').fill('100');
  await squat.getByLabel('Set 1 reps').fill('5');
  await squat.getByRole('button', { name: 'Add set' }).click();
  await expect(squat.getByLabel('Set 4 weight')).toHaveValue('100');
  await squat.getByLabel('Set 2 reps').fill('5');
  await squat.getByRole('button', { name: 'Set 1 done' }).click();
  await expect(page.getByRole('timer', { name: 'Rest timer' })).toBeVisible();
  await squat.getByRole('button', { name: /Set 1\. Mark as warm-up/ }).click();
  await expect(page.getByText('Saved on this device')).toBeVisible();

  // Accidental refresh — the in-progress workout comes back.
  await page.reload();
  await expect(page.getByRole('article', { name: 'Back squat' }).getByLabel('Set 1 weight')).toHaveValue('100');
  await expect(page.getByRole('article', { name: 'Back squat' }).getByLabel('Set 2 reps')).toHaveValue('5');
  await page.goto('/train');
  await expect(page.getByText('Workout in progress')).toBeVisible();
  await page.getByText('Workout in progress').click();

  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('no reps');
  await page.getByRole('button', { name: 'Finish anyway' }).click();
  await expect(page.getByRole('heading', { name: 'Workout complete' })).toBeVisible();
  await page.getByRole('link', { name: 'Done' }).click();

  await page.goto('/train?tab=history');
  await page.getByRole('link', { name: /Legs/ }).first().click();
  const sq = page.getByRole('article', { name: 'Back squat' });
  await expect(sq.getByLabel('Set 1 weight')).toHaveValue('100');
  await sq.getByLabel('Set 2 reps').fill('6');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved')).toBeVisible();

  await page.goto('/train/strength/ex_squat');
  await expect(page.getByText('Latest working weight')).toBeVisible();
  await expect(page.getByText(/1 sessions|log 2 more sessions/i).first()).toBeVisible();
});
