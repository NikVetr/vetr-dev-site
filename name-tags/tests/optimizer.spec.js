import { expect, test } from '@playwright/test';
import { DEFAULT_STYLE } from '../core/request.js';

test('tune checked tags on slider release and reproduce the result across sheets', async ({ page }) => {
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    /** @type {any} */ (window).jobs = 0;
    Worker.prototype.postMessage = function (request) {
      if (request.request) /** @type {any} */ (window).jobs++;
      return send.call(this, request);
    };
  });
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(async () => {
    const app = /** @type {any} */ (window).NameTags;
    await app.submit({ ...app.getRequest(), names: ['Ada Lovelace', 'Alan Turing', 'Ada Lovelace'], cells: [1, 2, 1] });
  });
  const firstSheet = await page.evaluate(() => /** @type {any} */ (window).NameTags.exportSvgText(1));
  const secondSheet = await page.evaluate(() => /** @type {any} */ (window).NameTags.exportSvgText(2));
  await page.getByRole('button', { name: 'Deselect all' }).click();
  await page.locator('#sheet-options input').nth(1).check();
  await page.getByRole('checkbox', { name: 'Cell 1 · Ada Lovelace' }).check();
  await page.locator('#optimizer-panel summary').click();
  for (const key of Object.keys(DEFAULT_STYLE.optimizer)) {
    await expect(page.locator(key === 'two_stage_iar2f' ? '#two-stage-fit' : '#range-' + key)).toHaveCount(1);
  }

  const jobs = () => page.evaluate(() => /** @type {any} */ (window).jobs);
  const before = await jobs();
  const slider = page.locator('#range-mean_ntwists');
  await slider.evaluate((/** @type {HTMLInputElement} */ element) => {
    for (const value of ['1.6', '1.8', '2.2']) {
      element.value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await expect(page.locator('#value-mean_ntwists')).toHaveValue('2.2');
  await page.waitForTimeout(400); // longer than the automatic generation debounce
  expect(await jobs()).toBe(before);
  await slider.dispatchEvent('change');
  await expect.poll(jobs).toBe(before + 1);
  await expect(page.locator('#status')).toContainText('Done');
  await expect(page.locator('#sheet-options input').nth(1)).toBeChecked();
  const mixed = await page.evaluate(() => {
    const app = /** @type {any} */ (window).NameTags;
    return { request: app.getRequest(), first: app.exportSvgText(1), second: app.exportSvgText(2) };
  });
  expect(mixed.first).toBe(firstSheet);
  expect(mixed.second).not.toBe(secondSheet);
  expect(mixed.request.names.map((/** @type {any} */ n) => Boolean(n.fixed_fit))).toEqual([true, true, false]);
  await page.evaluate(async request => { await /** @type {any} */ (window).NameTags.submit(request); }, mixed.request);
  await expect(page.locator('.tag-caption input:checked')).toHaveCount(0);
  expect(await page.evaluate(() => /** @type {any} */ (window).NameTags.exportSvgText(2))).toBe(mixed.second);
  await page.getByRole('button', { name: 'Select all', exact: true }).click();
  await expect(page.locator('.tag-caption input:checked')).toHaveCount(2);
  await page.locator('#undo-replace').click();
  await expect(page.locator('.tag-caption input:checked')).toHaveCount(0);
  await page.locator('#redo').click();
  await expect(page.locator('.tag-caption input:checked')).toHaveCount(2);

  await page.locator('#auto-generate').uncheck();
  await expect(page.locator('#range-start_h2')).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Automatic initial decoration height' }).uncheck();
  await expect(page.locator('#range-start_h2')).toBeEnabled();
  await page.locator('#value-start_h2').fill('0.47');
  await page.locator('#value-start_h2').press('Tab');
  await expect(page.locator('#stale')).toBeVisible();
  expect(await page.evaluate(() => /** @type {any} */ (window).NameTags.getRequest().style.optimizer.start_h2)).toBe(0.47);
  for (const [width, height] of [[390, 844], [3840, 2160]]) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});
