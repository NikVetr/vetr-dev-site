import { expect, test } from '@playwright/test';
import { gateWorker } from '../../shared/tests/worker-gate.mjs';

test('a value goal follows the current answer through overshoot, reset and Back', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('correlation-geometry/?tutorial');
  const next = page.locator('[data-tour="next"]');
  const degrees = page.locator('#cos-phi-number');
  await next.click();
  await degrees.fill('0');
  await next.click();
  await degrees.fill('180');
  await expect(next).toBeEnabled();
  await degrees.fill('294');
  await expect(next).toBeDisabled();
  await expect(page.locator('.tutorial-done')).toBeEmpty();
  await degrees.fill('180');
  await page.locator('.tour-step-reset').click();
  await expect(next).toBeEnabled();
  await page.locator('[data-tour="back"]').click();
  await expect(next).toBeDisabled();
  await expect(degrees).toHaveValue('180');
});

test('the verdict distinguishes opening a collider path from blocking a mediated path', async ({ page }) => {
  await page.goto('dag-adjustment/?tutorial');
  await page.locator('#adjust-preset [value="collider"]').check();
  await page.locator('[data-tour="next"]').click();
  await page.locator('#adjust-set [value="C"]').check();
  const verdict = page.locator('#adjust-verdict');
  await expect(verdict).toContainText('0.200');
  await expect(verdict).toContainText('non-causal path');
  await expect(verdict).not.toContainText('removes part');
  await page.locator('[data-tour="end"]').click();
  await page.locator('#adjust-preset [value="mediator"]').check();
  await page.locator('#adjust-set [value="M"]').check();
  await expect(verdict).toContainText('blocks the causal path');
});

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
