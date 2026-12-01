import { expect, test } from '@playwright/test';
import { onboard } from './helpers';

const today = new Date();
const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1, 18, 0).toISOString();
const end = new Date(new Date(start).getTime() + 55 * 60000).toISOString();
const WORKOUT = {
  id: 'hw1',
  title: 'Upper (Hevy)',
  description: null,
  start_time: start,
  end_time: end,
  updated_at: end,
  created_at: end,
  exercises: [
    {
      index: 0,
      title: 'Bench Press (Barbell)',
      notes: null,
      exercise_template_id: 'T_BENCH',
      superset_id: null,
      sets: [
        { index: 0, type: 'warmup', weight_kg: 40, reps: 10, rpe: null },
        { index: 1, type: 'normal', weight_kg: 70, reps: 8, rpe: 8 },
      ],
    },
  ],
};

test('connects to Hevy, syncs workouts and shows them in Train', async ({ page }) => {
  let keySeen = '';
  await page.route('https://api.hevyapp.com/**', async (route) => {
    const url = new URL(route.request().url());
    keySeen = route.request().headers()['api-key'] ?? '';
    const ok = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (keySeen !== 'GOOD') return route.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    if (url.pathname === '/v1/user/info') return ok({ data: { id: 'u', name: 'Gym Person', is_pro: true } });
    if (url.pathname === '/v1/workouts/events') return ok({ page: 1, page_count: 1, events: [{ type: 'updated', workout: WORKOUT }] });
    if (url.pathname === '/v1/exercise_templates/T_BENCH') return ok({ id: 'T_BENCH', title: 'Bench Press (Barbell)', type: 'weight_reps', primary_muscle_group: 'chest', equipment: 'barbell', is_custom: false });
    if (url.pathname === '/v1/body_measurements') return ok({ page: 1, page_count: 1, body_measurements: [] });
    return route.fulfill({ status: 404, body: '{}' });
  });

  await onboard(page);
  await page.goto('/data');
  const card = page.getByRole('region', { name: 'Hevy sync' }).or(page.locator('section[aria-labelledby="hevy-h"]'));
  await card.getByLabel('Hevy API key').fill('BAD');
  await card.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByText(/rejected the API key/)).toBeVisible();

  await card.getByLabel('Hevy API key').fill('GOOD');
  await card.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByText('Connected to Hevy as Gym Person')).toBeVisible();
  await expect(page.getByText('Hevy: 1 new workout')).toBeVisible();
  await expect(card).toContainText('Connected as Gym Person');

  await page.goto('/train?tab=history');
  const row = page.getByRole('link', { name: /Upper \(Hevy\)/ });
  await expect(row).toContainText('Hevy');
  await row.click();
  await expect(page.getByText('Imported from Hevy.')).toBeVisible();
  const bench = page.getByRole('article', { name: 'Bench press' });
  await expect(bench.getByLabel('Set 2 weight')).toHaveValue('70');
  await expect(bench.getByRole('button', { name: /warm-up\. Mark as working set/ })).toBeVisible();

  // Sync again from Train: nothing new, no duplicates.
  await page.goto('/train');
  await page.getByRole('button', { name: 'Sync from Hevy' }).click();
  await expect(page.getByText('Hevy: 1 updated')).toBeVisible();
  await page.goto('/train?tab=history');
  await expect(page.getByRole('link', { name: /Upper \(Hevy\)/ })).toHaveCount(1);
});
