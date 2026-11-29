import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

test('photos chosen while the example manifest is still loading are not replaced by the example', async ({ page }) => {
  /** @type {(value?: unknown) => void} */ let requested = () => {};
  /** @type {(value?: unknown) => void} */ let release = () => {};
  const manifestRequested = new Promise((resolve) => { requested = resolve; });
  const held = new Promise((resolve) => { release = resolve; });
  await page.route('**/photomosaic/examples/manifest.json', async (route) => {
    requested();
    await held;
    await route.continue();
  });
  await page.goto('./');
  await manifestRequested; // the startup example has begun, and is waiting for its manifest
  await page.locator('#photo-files').setInputFiles(['t01.png', 't02.png', 't03.png'].map((name) => fileURLToPath(new URL(`fixtures/photos/${name}`, import.meta.url))));
  await expect(page.locator('#photo-count')).toHaveText('3 photos');
  release();
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#photo-count')).toHaveText('3 photos');
  await expect(page.locator('#photo-status')).toContainText('Chosen photos: 3 photos read.');
  // The example target, which nothing replaced, still loads.
  await expect(page.locator('#target-status')).toContainText('Red Fuji');
});
