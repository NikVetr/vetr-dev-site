import { test, expect } from '@playwright/test';
import { gateWorker } from '../../shared/tests/worker-gate.mjs';

const open = async (/** @type {import('@playwright/test').Page} */ page) => {
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true', { timeout: 20000 });
};

test('a render that finishes after edits keeps them and shows its result out of date', async ({ page }) => {
  const gate = await gateWorker(page, '**/text-in-image/worker.js');
  await open(page);
  await page.locator('#text').fill('The words that are rendered.');
  await page.locator('#text').blur();
  expect(await gate.hold()).toBe(1);
  await page.locator('#render').click();
  await expect(page.locator('html')).toHaveAttribute('data-busy', 'true');
  await page.locator('#rotation').fill('42');
  await page.locator('#text').fill('Newer words, typed while it rendered.');
  await gate.release();
  await expect(page.locator('html')).not.toHaveAttribute('data-busy');
  await expect(page.locator('#rotation')).toHaveValue('42');
  await expect(page.locator('#text')).toHaveValue('Newer words, typed while it rendered.');
  await expect(page.locator('#stale')).toBeVisible();
  await expect(page.locator('#stale')).toContainText('the text and settings changed since this was rendered');
  const rendered = await page.evaluate(() => /** @type {any} */ (window).TextInImage.getResult().settings.layout.rotation);
  expect(rendered).toBe(0);
  // Rendering again brings the result up to date.
  await page.locator('#render').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-busy');
  await expect(page.locator('#stale')).toBeHidden();
  expect(await page.evaluate(() => /** @type {any} */ (window).TextInImage.getResult().settings.layout.rotation)).toBe(42);
});
