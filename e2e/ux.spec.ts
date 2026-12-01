import { expect, test } from '@playwright/test';
import { loadSample, onboard } from './helpers';

const ROUTES = ['/', '/nutrition', '/nutrition?tab=trends', '/nutrition?tab=energy', '/nutrition?tab=foods', '/train', '/train?tab=plan', '/train?tab=templates', '/train?tab=history', '/train/strength', '/train/exercises', '/progress', '/measurements', '/measurements?tab=photos', '/activity', '/recovery', '/review', '/achievements', '/settings', '/data', '/more', '/log'];

test('every screen renders with sample data, without errors or horizontal overflow', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await onboard(page);
  await loadSample(page);
  for (const r of ROUTES) {
    await page.goto(r);
    await expect(page.locator('main h1').first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${r}`).toBeLessThanOrEqual(1);
  }
  expect(errors).toEqual([]);
});

test('empty states appear on a fresh install', async ({ page }) => {
  await onboard(page);
  await page.goto('/train?tab=history');
  await expect(page.getByText('No workout history yet')).toBeVisible();
  await page.goto('/measurements');
  await expect(page.getByText('No measurements yet')).toBeVisible();
  await page.goto('/review');
  await expect(page.getByText(/Log calories on at least 3 days/)).toBeVisible();
});

test('navigation highlights the current destination', async ({ page, isMobile }) => {
  await onboard(page);
  const nav = page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).first();
  await nav.getByRole('link', { name: 'Progress' }).click();
  await expect(page).toHaveURL(/\/progress/);
  await expect(nav.getByRole('link', { name: 'Progress' })).toHaveAttribute('aria-current', 'page');
  if (isMobile) {
    await nav.getByRole('link', { name: 'More' }).click();
    await page.getByRole('link', { name: /Recovery/ }).click();
    await expect(nav.getByRole('link', { name: 'More' })).toHaveClass(/text-lime/);
  }
});

test('works offline after the first visit', async ({ page, context }) => {
  await onboard(page);
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return !!reg.active;
  });
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Good|Late/);
  await page.goto('/review');
  await expect(page.getByRole('heading', { name: 'Review' })).toBeVisible();
  await context.setOffline(false);
});

test('keyboard users can skip to content and open quick actions', async ({ page }) => {
  await onboard(page);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.getByRole('button', { name: 'Quick actions' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Log weight' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem', { name: 'Log weight' })).toHaveCount(0);
});
