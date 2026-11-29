import { expect, test } from '@playwright/test';

test('the PNG export bounds both sides, and says so at the width field', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  const card = await page.evaluate(async () => (await /** @type {any} */ (window).MessageCollage.submit({ messages: ['Tall and narrow', 'cards', 'grow downward'], width_in: 1, height_in: 4, fill: 0.3 })).card);
  expect(card.height_in / card.width_in).toBeGreaterThanOrEqual(4);
  const width = page.locator('#png-width');
  await width.fill('4500'); // 4500 × 18000 pixels or more
  await expect(page.locator('#png-note')).toContainText('Too large');
  await expect(width).toHaveAttribute('aria-invalid', 'true');
  const error = await page.evaluate(() => /** @type {any} */ (window).MessageCollage.exportPngBlob({ width: 4500 }).then(() => '', (/** @type {Error} */ e) => e.message));
  expect(error).toMatch(/neither side can be more than 16000/);
  await width.fill('1000');
  await expect(width).not.toHaveAttribute('aria-invalid');
  await expect(page.locator('#png-note')).toContainText('The PNG is 1000 ×');
  expect(await page.evaluate(async () => (await /** @type {any} */ (window).MessageCollage.exportPngBlob({ width: 1000 })).size)).toBeGreaterThan(0);
});
