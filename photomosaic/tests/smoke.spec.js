import { expect, test } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';

const FIXTURES = new URL('./fixtures/', import.meta.url).pathname;

/** @param {import('@playwright/test').Page} page */
async function open(page) {
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
}

const overflow = (/** @type {import('@playwright/test').Page} */ page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('makes the example mosaic on load, as R does, and exposes the API', async ({ page }) => {
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  await expect(page.locator('#photo-count')).toHaveText('442 photos');
  await expect(page.locator('#grid-note')).toHaveText('25 columns × 17 rows = 425 cells for 442 photos (17 left out).');
  await expect(page.locator('#summary')).toContainText('425 of 442, each once');
  await expect(page.locator('#stale')).toBeHidden();
  await page.locator('#photo-preview summary').click();
  await expect(page.locator('#contact-key')).toBeVisible();

  const api = await page.evaluate(async () => {
    const app = /** @type {any} */ (window).Photomosaic;
    const result = app.getResult();
    const request = app.getRequest();
    const lab = await app.submit({ ...request, metric: 'lab' });
    const png = await app.exportPngBlob({ tileWidth: 8 });
    let error = null;
    try {
      await app.submit({ ...request, columns: 100, colour: 'red' });
    } catch (/** @type {any} */ e) {
      error = { name: e.name, code: e.code, paths: e.issues.map((/** @type {any} */ i) => i.path) };
    }
    return {
      total: result.cost.total, cells: result.assignment.length, unique: new Set(result.assignment).size,
      labMetric: lab.settings.metric, onView: app.getResult() === result,
      png: [png.type, png.size > 10000], error,
    };
  });
  // R's total for this example (imgdir2grid.R, set.seed(1)), whose photos Chromium decodes as R's libjpeg does
  expect(Math.abs(api.total - 638773.948078802)).toBeLessThan(1e-6);
  expect(api).toMatchObject({ cells: 425, unique: 425, labMetric: 'lab', onView: true, png: ['image/png', true] });
  expect(api.error).toEqual({ name: 'PhotomosaicError', code: 'invalid_request', paths: ['colour'] });
  expect(errors).toEqual([]);
});

test('selects cells by pointer and keys, redraws with display options, flags stale and bad settings', async ({ page }) => {
  await open(page);
  const mosaic = page.locator('#mosaic');
  const box = /** @type {{ x: number, y: number, width: number, height: number }} */ (await mosaic.boundingBox());
  await mosaic.click({ position: { x: box.width - 2, y: box.height - 2 } });
  await expect(page.locator('#detail-caption')).toContainText('Row 17, column 25:');
  await mosaic.press('ArrowUp');
  await mosaic.press('ArrowLeft');
  await expect(page.locator('#detail-caption')).toContainText('Row 16, column 24:');

  await page.locator('#tint').fill('40');
  await expect(page.locator('#tint-value')).toHaveText('40%');
  await page.locator('#fit').selectOption('crop');
  await expect(page.locator('#stale')).toBeHidden(); // display options do not change the match

  await page.locator('#metric').selectOption('lab');
  await expect(page.locator('#stale')).toHaveText(/Out of date: the matching settings changed/);
  await page.getByRole('button', { name: 'Generate' }).click();
  await expect(page.locator('#stale')).toBeHidden();
  await expect(page.locator('#summary')).toContainText('CIELAB');

  // 600 cells for 442 photos needs reuse. (A 60-column grid, 2400 cells for 2652 photo uses, took
  // 51 s to match on a busy machine, past the 30 s wait for its summary; the flags do not depend on its size.)
  await page.locator('#grid-rule').selectOption('columns');
  await page.locator('#columns').fill('30');
  await expect(page.locator('#grid-note')).toContainText('more than 442 photos');
  await page.getByRole('button', { name: 'Generate' }).click();
  await expect(page.locator('#run-issues')).toContainText('Columns: a 30 × 20 grid has 600 cells, more than 442 photos used at most 1 time each can fill; use fewer columns, or maxUses 2 or more');
  await expect(page.locator('#columns')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#stale')).toContainText('the last run failed');
  await page.locator('#max-uses').fill('2');
  await page.getByRole('button', { name: 'Generate' }).click();
  await expect(page.locator('#summary')).toContainText('each at most 2 times');
  await expect(page.locator('#columns')).not.toHaveAttribute('aria-invalid', 'true');
});

test('reads chosen photos and target, and fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  expect(await page.locator('.results-card').evaluate(el => el.getBoundingClientRect().top + scrollY)).toBeLessThan(1000);
  expect(await page.locator('#mosaic').evaluate(el => el.getBoundingClientRect().top + scrollY)).toBeLessThan(1100);
  await expect(page.locator('#photo-preview')).not.toHaveAttribute('open', '');
  const photoToggle = page.locator('#photo-preview summary');
  await photoToggle.focus();
  await photoToggle.press('Enter');
  await expect(page.locator('#contact-sheet')).toBeVisible();
  expect(await page.locator('#contact-sheet').evaluate(el => el.clientWidth)).toBeGreaterThan(100);
  await expect(page.locator('#contact-sheet')).toHaveAttribute('aria-label', '442 photos, 17 of them not used in the mosaic on view');
  await photoToggle.press('Enter');
  await page.locator('.results-link').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#results-heading')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#generate')).toBeFocused();
  const photos = readdirSync(`${FIXTURES}photos`).map((f) => `${FIXTURES}photos/${f}`);
  await page.locator('#photo-files').setInputFiles(photos);
  await expect(page.locator('#photo-count')).toHaveText('36 photos');
  await page.locator('#target-file').setInputFiles(`${FIXTURES}target-wide.png`);
  await expect(page.locator('#target-status')).toContainText('target-wide.png: 48 × 38 pixels');
  await expect(page.locator('#stale')).toContainText('the photos and target changed');
  await page.getByRole('button', { name: 'Generate' }).click();
  await expect(page.locator('#summary')).toContainText('6 columns × 5 rows = 30 cells');
  // the fixture's R total (tests/fixtures/r-parity.json, seed 1): PNGs decode the same everywhere
  const total = await page.evaluate(() => /** @type {any} */ (window).Photomosaic.getResult().cost.total);
  const fromR = JSON.parse(readFileSync(`${FIXTURES}r-parity.json`, 'utf8')).runs[0].total;
  expect(Math.abs(total - fromR)).toBeLessThan(1e-6 * fromR);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});


test('sunflower preset makes a denser bounded-reuse mosaic and exports the displayed tint', async ({ page }) => {
  await open(page);
  await page.locator('#sunflower-example').click();
  await expect(page.locator('#sunflower-example')).toBeEnabled();
  await expect(page.locator('#grid-note')).toContainText('40 columns × 30 rows = 1,200 cells');
  await expect(page.locator('#tint-value')).toHaveText('45%');
  await expect(page.locator('#stale')).toBeHidden();
  const detail = await page.evaluate(async () => {
    const app = /** @type {any} */ (window).Photomosaic;
    const result = app.getResult();
    const uses = new Map();
    for (const photo of result.assignment) uses.set(photo, (uses.get(photo) ?? 0) + 1);
    const bitmap = await createImageBitmap(await app.exportPngBlob({ tileWidth: 8 }));
    const size = [bitmap.width, bitmap.height];
    bitmap.close();
    const expected = await app.exportPngBlob({ tileWidth: 8, fit: 'keep', tint: 0.45 });
    const actual = await app.exportPngBlob({ tileWidth: 8 });
    return { settings: result.settings, cells: result.assignment.length, maxUses: Math.max(...uses.values()), size,
      sameTint: Array.from(new Uint8Array(await actual.arrayBuffer())).join() === Array.from(new Uint8Array(await expected.arrayBuffer())).join() };
  });
  expect(detail).toEqual({ settings: { columns: 40, maxUses: 3, metric: 'hsl-r', seed: 1 }, cells: 1200, maxUses: 3, size: [320, 240], sameTint: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
