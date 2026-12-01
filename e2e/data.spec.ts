import { expect, test } from '@playwright/test';
import { onboard } from './helpers';

test('exports a backup, rejects an invalid one, and imports a valid one', async ({ page }) => {
  await onboard(page);
  await page.goto('/data');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export data only (.json)' }).click();
  const file = await dl;
  const path = await file.path();
  expect(file.suggestedFilename()).toMatch(/cut-track-backup-.*\.json/);

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Choose .json or .zip/ }).click();
  await (await chooser).setFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"cut-track","schemaVersion":2,"data":{"weighIns":[{"id":"x","localDate":"nope","weightKg":-1}]}}') });
  await expect(page.getByText("This file can't be imported. Nothing was changed.")).toBeVisible();

  const chooser2 = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Choose .json or .zip/ }).click();
  await (await chooser2).setFiles(path!);
  await expect(page.getByText('Backup is valid.')).toBeVisible();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText(/Imported \d+ records/)).toBeVisible();
});

test('delete all data requires typing DELETE', async ({ page }) => {
  await onboard(page);
  await page.goto('/data');
  const btn = page.getByRole('button', { name: 'Delete everything' });
  await expect(btn).toBeDisabled();
  await page.getByLabel(/Type DELETE to confirm/).fill('DELETE');
  await btn.click();
  await expect(page.getByText('All data deleted')).toBeVisible();
});
