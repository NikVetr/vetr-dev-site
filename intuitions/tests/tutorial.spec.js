import { expect, test } from '@playwright/test';
import { gateWorker } from '../../shared/tests/worker-gate.mjs';

test('the coin tutorial accepts either input and waits for the new simulation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const gate = await gateWorker(page, '**/intuitions/lib/worker.js');
  await page.goto('probability-puzzles/?tutorial');
  await expect(page.locator('#coins-readout')).toContainText('5 heads in a row');
  const next = page.locator('[data-tour="next"]');
  await next.click();
  await expect(next).toBeDisabled();
  await gate.hold();
  await page.locator('#coins-heads-range').press('Home');
  await expect(page.locator('#coins-figures')).toHaveAttribute('data-stale', 'true');
  await expect(next).toBeDisabled();
  await gate.release();
  await next.click();
  await page.locator('#coins-heads-number').fill('3');
  await expect(page.locator('#coins-readout')).toContainText('3 heads in a row');
  await expect(next).toBeDisabled();
  await page.locator('#coins-heads-number').fill('5');
  await next.click();
  await page.locator('#coins-new-seed').click();
  await next.click();
  await expect(page.locator('#coins-curve')).toBeInViewport();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('.tutorial-panel')).toBeHidden();
});
