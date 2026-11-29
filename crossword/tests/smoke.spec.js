import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const smallExample = readFileSync(new URL('fixtures/weather.txt', import.meta.url), 'utf8');

/** @param {import('@playwright/test').Page} page */
async function open(page) {
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
}

const overflow = (/** @type {import('@playwright/test').Page} */ page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('loads the saved example immediately and exposes the API', async ({ page }) => {
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  await expect(page.locator('#entry-count')).toHaveText('94 entries');
  await expect(page.locator('#target-status')).toContainText('Example heart: 64 × 64 pixels');
  await expect(page.locator('#crossword-choice input')).toHaveCount(1);
  await expect(page.locator('#grid-filled svg text')).not.toHaveCount(0);
  await expect(page.locator('#clues-across li, #clues-down li')).toHaveCount(94);
  await expect(page.locator('#terms tr')).toHaveCount(7);
  await expect(page.locator('#status')).toContainText('Loaded 94-entry example');

  await page.getByLabel('Greedy layout').check();
  const greedy = await page.locator('#score').textContent();
  await page.getByLabel('After refinement').check();
  expect(await page.locator('#score').textContent()).not.toBe(greedy);

  const api = await page.evaluate(async () => {
    const app = /** @type {any} */ (window).Crossword;
    const result = await app.submit({
      entries: [{ clue: 'Falls from clouds', answer: 'Rain' }, { clue: 'White winter cover', answer: 'Snow' }, { clue: 'Moving air', answer: 'Wind' }, { clue: 'Tempest', answer: 'Storm' }, { clue: 'Light fog', answer: 'Mist' }],
      // these five words share few letters: a single layout places them about half the time
      search: { seed: 4, nIter: 5, nXwords: 2, maxAttemptsXword: 20 },
    });
    const png = await app.exportPngBlob({ style: 'blank' });
    let error = null;
    try {
      await app.submit({ entries: [{ answer: 'hail' }, { answer: 'Hail' }] });
    } catch (/** @type {any} */ e) {
      error = { name: e.name, code: e.code, path: e.issues[0].path };
    }
    return {
      crosswords: result.crosswords.length,
      same: JSON.stringify(result) === JSON.stringify(app.getResult()),
      svg: app.exportSvgText().slice(0, 4),
      png: [png.type, png.size > 1000],
      request: app.getRequest().entriesText.split('\n')[0],
      error,
    };
  });
  expect(api).toEqual({
    crosswords: 2, same: true, svg: '<svg', png: ['image/png', true], request: 'Falls from clouds : Rain',
    error: { name: 'CrosswordError', code: 'invalid_request', path: 'entries[1].answer' },
  });
  // The rejected request left the page showing the accepted one.
  await expect(page.locator('#crossword-choice input')).toHaveCount(2);
  await expect(page.locator('#entry-count')).toHaveText('5 entries');
  await expect(page.locator('#target-status')).toContainText('No picture');
  expect(errors).toEqual([]);
});

test('the page API keeps structured clues editable and loads the picture threshold the run used', async ({ page }) => {
  await open(page);
  const entries = [{ answer: 'Rain' }, { clue: 'Ratio 3:4, or a time: 3:04', answer: 'Snow' }, { clue: 'Moving\nair', answer: 'Wind' }, { clue: '"Tempest" — 嵐', answer: 'Storm' }, { clue: 'Light fog', answer: 'Mist' }];
  const text = ' : Rain\nRatio 3:4, or a time: 3:04 : Snow\nMoving air : Wind\n"Tempest" — 嵐 : Storm\nLight fog : Mist\n';
  // black, mid grey (R + G + B = 1.5), white, white: the grey is filled at the default threshold, 2.75, but not at 1
  const rgba = { width: 4, height: 1, data: btoa(String.fromCharCode(0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255, 255, 255, 255, 255)) };
  const search = { seed: 4, nIter: 5, nXwords: 1, maxAttemptsXword: 50 };
  const loaded = await page.evaluate(async ({ entries, rgba, search }) => {
    const app = /** @type {any} */ (window).Crossword;
    await app.submit({ entries, target: { rgba, darkThreshold: 1 }, search });
    const strict = { request: app.getRequest(), status: document.querySelector('#target-status')?.textContent };
    await app.submit({ entries, target: { rgba }, search });
    const loose = { request: app.getRequest(), status: document.querySelector('#target-status')?.textContent };
    await app.submit(loose.request); // regenerating from the page's own request
    return { strict, loose };
  }, { entries, rgba, search });
  expect(loaded.strict.request.entriesText).toBe(text);
  expect(loaded.strict.request.target.darkThreshold).toBe(1);
  expect(loaded.strict.status).toContain('1 to fill');
  expect(loaded.loose.request.target.darkThreshold).toBe(2.75);
  expect(loaded.loose.status).toContain('2 to fill');
  await expect(page.locator('#dark-threshold')).toHaveValue('2.75');
  await expect(page.locator('#entry-issues')).toBeHidden();
  await expect(page.locator('#stale')).toBeHidden();
});

test('shows the layout while it refines, and stops', async ({ page }) => {
  await open(page);
  await page.locator('#entries').fill(smallExample);
  await page.getByLabel('MCMC iterations each').fill('100000');
  await page.getByRole('button', { name: 'Generate' }).click();
  await expect(page.locator('#progress-grid svg')).toBeVisible();
  await expect(page.locator('#status')).toContainText(/Crossword 1: iteration \d+ of 100000/);
  await expect(page.getByRole('button', { name: 'Generate' })).toBeDisabled();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('#status')).toHaveText('Stopped');
  await expect(page.locator('#progress-grid')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Generate' })).toBeEnabled();
  await expect(page.locator('#crossword-choice input')).toHaveCount(1); // the previous result stays
});

test('flags bad entry lines, and refines the crossword shown', async ({ page }) => {
  await open(page);
  const entries = page.locator('#entries');
  await entries.fill('Frozen rain : Hail\nno colon\nMist : Fog\n');
  await expect(page.locator('#entry-issues')).toContainText('Line 2: has no ":"');
  await expect(entries).toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: 'Load example' }).click();
  await expect(page.locator('#entry-issues')).toBeHidden();

  await page.locator('#n-xwords').fill('2');
  await page.locator('#n-iter').fill('1');
  await page.getByRole('button', { name: 'Refine the one shown' }).click();
  await expect(page.locator('#status')).toContainText('Done in');
  await expect(page.locator('#crossword-choice input')).toHaveCount(2);
});

test('reads an uploaded picture with canvas', async ({ page }) => {
  await open(page);
  const png = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 50, height: 40 });
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 50, 40);
    ctx.fillStyle = '#000';
    ctx.fillRect(10, 5, 30, 30);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.locator('#target-file').setInputFiles({ name: 'square.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(page.locator('#target-status')).toHaveText('square.png: 50 × 40 pixels, 900 to fill.');
  await expect(page.getByLabel(/Darkness threshold/)).toBeEnabled();
  await page.locator('#entries').fill(smallExample);
  await page.locator('#n-iter').fill('5');
  await page.getByRole('button', { name: 'Generate' }).click();
  await expect(page.locator('#status')).toContainText('Done in');
  const target = await page.evaluate(() => /** @type {any} */ (window).Crossword.getResult().settings.target);
  expect(target).toEqual({ width: 50, height: 40, cells: 900 });
});

test('fits a 390 px phone without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  expect(await overflow(page)).toBe(0);
  const results = await page.locator('.results-card').boundingBox();
  const target = await page.locator('#target-heading').boundingBox();
  expect(results && target && results.y < target.y).toBe(true);
  const svgWidth = await page.locator('#grid-filled svg').evaluate((svg) => svg.getBoundingClientRect().right);
  expect(svgWidth).toBeLessThanOrEqual(390);
  await page.locator('.method-card summary').click();
  expect(await overflow(page)).toBe(0);
});

test('Load example and Clear preserve replaced entries, settings and target for Undo', async ({ page }) => {
  await open(page);
  await page.locator('#entries').fill('A frozen drop : Hail\nMoving air : Wind');
  await page.locator('#n-iter').fill('17');
  await page.getByRole('button', { name: 'No picture' }).click();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('#entries')).toHaveValue('A frozen drop : Hail\nMoving air : Wind');
  await page.getByRole('button', { name: 'Load example' }).click();
  await expect(page.locator('#entry-count')).toHaveText('94 entries');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('#entries')).toHaveValue('A frozen drop : Hail\nMoving air : Wind');
  await expect(page.locator('#n-iter')).toHaveValue('17');
  await expect(page.locator('#target-status')).toContainText('No picture');
  await expect(page.locator('#stale')).toContainText('Out of date');
});
