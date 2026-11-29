import { test, expect } from '@playwright/test';
import { pickReader } from './controls.js';

// The catalogues are held in the page's own routes, which a service worker would bypass.
test.use({ serviceWorkers: 'block' });

test('the latest reader language wins when an earlier choice finishes loading last', async ({ page }) => {
  /** @type {Map<string, () => void>} */
  const held = new Map();
  await page.route(/\/data\/i18n\/(ar|fr)\.json$/, async (route) => {
    const code = /(ar|fr)\.json$/.exec(route.request().url())?.[1] ?? '';
    await new Promise((resolve) => held.set(code, () => resolve(undefined)));
    await route.continue();
  });
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  await pickReader(page, 'العربية');
  await pickReader(page, 'Français');
  await expect.poll(() => held.size).toBe(2);
  held.get('fr')?.();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  const arabic = page.waitForEvent('requestfinished', (request) => request.url().endsWith('/data/i18n/ar.json'));
  held.get('ar')?.();
  await arabic;
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('.lang-picker-button').first()).toHaveText('Français');
  expect(await page.evaluate(() => localStorage.getItem('plg.reader'))).toMatch(/^"?fr"?$/);
});
