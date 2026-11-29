import { expect, test } from '@playwright/test';
import { gateWorker } from '../../shared/tests/worker-gate.mjs';

test('replacing a run from the API leaves the new run busy and stoppable', async ({ page }) => {
  const gate = await gateWorker(page, '**/message-collage/worker.js');
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  await gate.hold(); // the run that replaces the first starts a fresh worker, which starts held
  const during = await page.evaluate(async () => {
    const api = /** @type {any} */ (window).MessageCollage;
    const request = api.getRequest();
    const first = api.submit(request).then(() => 'finished', (/** @type {Error} */ error) => error.message);
    /** @type {any} */ (window).second = api.submit({ ...request, seed: request.seed + 1 });
    const outcome = await first;
    return { outcome, stopDisabled: /** @type {HTMLButtonElement} */ (document.getElementById('stop')).disabled,
      generateDisabled: /** @type {HTMLButtonElement} */ (document.getElementById('generate')).disabled,
      status: document.getElementById('status')?.textContent };
  });
  expect(during).toEqual({ outcome: 'stopped', stopDisabled: false, generateDisabled: true, status: 'Loading fonts…' });
  await gate.release();
  const seed = await page.evaluate(async () => (await /** @type {any} */ (window).second).card.seed);
  expect(seed).toBeGreaterThan(0);
  await expect(page.locator('#stop')).toBeDisabled();
  await expect(page.locator('#status')).toContainText('Done in');
});
