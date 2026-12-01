// Dev helper: onboard, load sample data, and screenshot routes at phone + desktop sizes.
// Usage: node scripts/shots.mjs <outDir> [route ...]
import { chromium } from 'playwright';
const [out, ...routes] = process.argv.slice(2);
const base = process.env.BASE ?? 'http://localhost:5173';
const browser = await chromium.launch();
for (const [label, vp] of [['m', { width: 390, height: 844 }], ['d', { width: 1366, height: 900 }]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(base);
  if (label === 'm') await page.screenshot({ path: `${out}/${label}-onboarding.png`, fullPage: true });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Start tracking' }).click();
  await page.waitForTimeout(400);
  await page.evaluate(() => import('/src/services/sampleData.ts').then((m) => m.loadSampleData()));
  await page.waitForTimeout(600);
  for (const r of routes.length ? routes : ['/']) {
    await page.goto(base + r);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/${label}${r.replace(/[/?=&]/g, '_')}.png`, fullPage: true });
  }
  if (errors.length) console.log(label, 'ERRORS:', [...new Set(errors)].slice(0, 8).join('\n'));
  await ctx.close();
}
await browser.close();
