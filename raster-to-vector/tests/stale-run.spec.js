import { test, expect } from '@playwright/test';
import { gateWorker } from '../../shared/tests/worker-gate.mjs';

test('a conversion that finishes after an option edit keeps the edit and shows its SVG out of date', async ({ page }) => {
  const gate = await gateWorker(page, '**/raster-to-vector/worker.js');
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  const colors = page.locator('[data-path="quantize.k"]');
  await colors.fill('3');
  await colors.blur();
  await gate.hold(); // each conversion has a fresh worker, which starts held
  await page.locator('#convert').click();
  await expect(page.locator('html')).toHaveAttribute('data-busy', 'true');
  await colors.fill('5');
  await gate.release();
  await expect(page.locator('html')).not.toHaveAttribute('data-busy');
  expect(await page.evaluate(() => /** @type {any} */ (window).RasterToVector.getResult().k)).toBe(3);
  await expect(colors).toHaveValue('5');
  await expect(page.locator('#stale')).toBeVisible();
  await expect(page.locator('#stale')).toContainText('the options changed since this was converted');
  await page.locator('#convert').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-busy');
  await expect(page.locator('#stale')).toBeHidden();
  expect(await page.evaluate(() => /** @type {any} */ (window).RasterToVector.getResult().k)).toBe(5);
});
