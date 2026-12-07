import { expect, test } from '@playwright/test';

/** @param {import('@playwright/test').Page} page */
async function open(page) {
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
}

const overflow = (/** @type {import('@playwright/test').Page} */ page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const logo = new URL('./fixtures/test_logo.svg', import.meta.url).pathname;

test('fits the example on load and exposes the API', async ({ page }) => {
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  await expect(page.locator('#name-count')).toHaveText('12 names');
  await expect(page.locator('#status')).toContainText('Done in');
  await expect(page.locator('#preview svg path')).toHaveCount(12 + 146 + 37); // DNA preset: cell outlines, glyphs, helix pieces
  await expect(page.locator('#downloads button')).toHaveText(['Sheet SVG']);
  const download = page.waitForEvent('download');
  await page.locator('#downloads button').click();
  expect((await download).suggestedFilename()).toBe('nametags_names_grid_1.svg');

  const api = await page.evaluate(async () => {
    const app = /** @type {any} */ (window).NameTags;
    const result = await app.submit({ names: ['Ada Lovelace', 'Alan Turing', 'Grace Hopper'], decoration: 'none', tray: { page_in: [6, 3], grid: [2, 1], cell_in: [2.19, 1.22], spacing_in: [0.3, 0], first_center_in: [1.5, 1.5] } });
    let error = null;
    try {
      await app.submit({ names: ['a|b|c'], colour: 1 });
    } catch (/** @type {any} */ e) {
      error = { name: e.name, code: e.code, paths: e.issues.map((/** @type {any} */ i) => i.path) };
    }
    return {
      sheets: result.sheets.map((/** @type {any} */ s) => s.file),
      same: JSON.stringify(result) === JSON.stringify(app.getResult()),
      svg: app.exportSvgText(2).slice(0, 5),
      request: app.getRequest().tray.grid,
      error,
    };
  });
  expect(api).toEqual({
    sheets: ['nametags_names_grid_1.svg', 'nametags_names_grid_2.svg'], same: true, svg: '<?xml', request: [2, 1],
    error: { name: 'NameTagsError', code: 'invalid_request', paths: ['colour', 'names[0]'] },
  });
  // The rejected request left the page showing the accepted one, with a choice of sheets.
  await expect(page.locator('#sheet-options input')).toHaveCount(2);
  await expect(page.locator('#downloads button')).toHaveText(['Sheet 1 SVG', 'Sheet 2 SVG']);
  await expect(page.locator('#tray-choice')).toHaveValue('custom');
  expect(errors).toEqual([]);
});

test('runs the other decorations and reports invalid input', async ({ page }) => {
  await open(page);
  await page.locator('#names').fill('Ada Lovelace\nAlan Turing');
  await page.locator('#decoration').selectOption('hershey_ekg');
  await page.locator('#generate').click();
  await expect(page.locator('#status')).toContainText('Done in');
  await expect(page.locator('#preview svg path')).not.toHaveCount(2);

  await page.locator('#decoration').selectOption('logo');
  await page.locator('#logo-file').setInputFiles(logo);
  await expect(page.locator('#logo-status')).toHaveText('Logo loaded: test_logo.svg (image/svg+xml).');
  await page.locator('#generate').click();
  await expect(page.locator('#status')).toContainText('Done in');
  await expect(page.locator('#preview svg path')).toHaveCount(2 + 4);
  await expect(page.locator('#downloads button')).toHaveText(['Sheet SVG']);

  await page.locator('#decoration').selectOption('none');
  await page.locator('#tray-choice').selectOption('custom');
  await page.locator('#tray-file').setInputFiles(new URL('../examples/tray-4x3.json', import.meta.url).pathname);
  await expect(page.locator('#tray-summary')).toContainText('tray-4x3.json: 12 cells');
  await page.locator('#generate').click();
  await expect(page.locator('#status')).toContainText('Done in');
  await page.locator('#preview-view').selectOption('sheet');
  await expect(page.locator('#preview svg')).toHaveAttribute('viewBox', '0 0 1152 576');

  await page.locator('#decoration').selectOption('dna');
  await page.locator('#names').fill('Ada Lovelace\nMary|Ann|Evans');
  await page.locator('#generate').click();
  await expect(page.locator('#issues li')).toHaveText(['Name 2 (line 2): use exactly one "|" between two non-empty lines: "Mary|Ann|Evans"']);
  await expect(page.locator('#names')).toHaveAttribute('aria-invalid', 'true');
});

test('marks the sheets out of date after an edit or a failed run, and their downloads too', async ({ page }) => {
  await open(page);
  await page.locator('#auto-generate').uncheck();
  await expect(page.locator('#stale')).toBeHidden();
  await page.locator('#names').fill('Changed Name');
  await expect(page.locator('#stale')).toHaveText('Out of date: the names changed since these sheets were made; press Generate to update them.');
  await expect(page.locator('#result')).toHaveAttribute('data-stale', '');
  await expect(page.locator('#downloads button')).toHaveText(['⚠ Out-of-date sheet SVG']);
  await page.locator('#restarts').fill('0');
  await expect(page.locator('#stale')).toContainText('the names and design changed');
  await page.locator('#generate').click();
  await expect(page.locator('#stale')).toContainText('the last run failed');
  await expect(page.locator('#issues li')).toHaveText(['Optimizer restarts per tag: must be an integer from 1 to 1000']);
  await expect(page.locator('#restarts')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#restarts')).toHaveAttribute('aria-describedby', 'issues');
  await page.locator('#restarts').fill('20');
  await page.locator('#generate').click();
  await expect(page.locator('#stale')).toBeHidden();
  await expect(page.locator('#restarts')).not.toHaveAttribute('aria-invalid');
  await expect(page.locator('#downloads button')).toHaveText(['Sheet SVG']);
  await expect(page.locator('#export-request')).toHaveText('Request JSON');
});

test('fits a phone screen without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.locator('.overlay summary').click();
  await page.locator('.method-card summary').click();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  const preview = await page.locator('#preview').boundingBox();
  expect(preview && preview.width <= 390).toBe(true);
});

test('Clear and Load example offer the names back', async ({ page }) => {
  await open(page);
  await page.locator('#names').fill('My own\nnames here');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('#undo-note')).toContainText('Cleared 2 names.');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#names')).toHaveValue('My own\nnames here');
  await expect(page.locator('#undo-note')).toBeHidden();
  await page.getByRole('button', { name: 'Load example' }).click();
  await expect(page.locator('#undo-note')).toContainText('Replaced your 2 names with the example.');
  await page.locator('#names').fill('An edit');
  await expect(page.locator('#undo-note')).toBeHidden();
});


test('angled corners select their proportions, take a line width and undo as one step', async ({ page }) => {
  await open(page);
  await page.locator('#names').fill('Marcus Davis\nGrace Hopper');
  await expect(page.locator('#corners-width-field')).toBeHidden();
  await expect(page.locator('#corners-style-field')).toBeHidden();
  await page.locator('#decoration').selectOption('corners');
  await expect(page.locator('#corners-style')).toHaveValue('lines');
  await page.locator('#corners-style').selectOption('triangles');
  await expect(page.locator('#line-layout')).toHaveValue('corners');
  await expect(page.locator('#corners-width-field')).toBeVisible();
  await expect(page.locator('#custom-decoration-controls')).toBeHidden();
  await page.locator('#corners-width').fill('0.03');
  await page.locator('#generate').click();
  await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).NameTags.getResult()?.tags.map((/** @type {any} */ t) => t.decoration))).toEqual(['corners', 'corners']);
  await expect(page.locator('#stale')).toBeHidden();
  const request = await page.evaluate(() => /** @type {any} */ (window).NameTags.getRequest());
  expect(request.corners).toEqual({ style: 'triangles', line_width: 0.03 });
  expect(request.style.optimizer.ratio_mean_b1_b2b3_w).toBe(0.75);
  expect(request.style.prop_dist).toBe(0.2);
  expect(request.style.optimizer.ratio_mean_b1b2_h).toBe(2.5);
  await page.locator('#corners-width').fill('0');
  await page.locator('#generate').click();
  await expect(page.locator('#issues li')).toContainText(['Corner line width']);
  await expect(page.locator('#corners-width')).toHaveAttribute('aria-invalid', 'true');
  await page.locator('#corners-width').fill('0.02');
  await page.locator('#decoration').selectOption('dna');
  await expect(page.locator('#line-layout')).toHaveValue('dna');
  await page.locator('#undo-replace').click();
  await expect(page.locator('#decoration')).toHaveValue('corners');
  await expect(page.locator('#line-layout')).toHaveValue('corners');
});

test('DNA default and original proportions round-trip through the request and preset control', async ({ page }) => {
  await open(page);
  await page.locator('#auto-generate').uncheck();
  await expect(page.locator('#line-layout')).toHaveValue('dna');
  const first = await page.evaluate(() => /** @type {any} */ (window).NameTags.getRequest());
  expect(first.style).toMatchObject({
    degree_name_overlap: 0.78, prop_dist: 0.28,
    optimizer: {
      ratio_mean_b1b2_w: 3.02, ratio_sd_b1b2_w: 6.59,
      ratio_mean_b1b2_h: 5.05, ratio_sd_b1b2_h: 0.75,
      ratio_mean_b2b3_w: 0.2, ratio_sd_b2b3_w: 0.2,
      ratio_mean_b1_b2b3_w: 0.98, ratio_sd_b1_b2b3_w: 0.025,
    },
  });
  await page.locator('#line-layout').selectOption('original');
  await expect(page.locator('#stale')).toBeVisible();
  await page.locator('#generate').click();
  await expect(page.locator('#stale')).toBeHidden();
  await expect(page.locator('#preview svg path')).toHaveCount(203);
  const original = await page.evaluate(() => /** @type {any} */ (window).NameTags.exportSvgText());
  await page.evaluate(async request => { await /** @type {any} */ (window).NameTags.submit(request); }, first);
  await expect(page.locator('#line-layout')).toHaveValue('dna');
  expect(await page.evaluate(() => /** @type {any} */ (window).NameTags.exportSvgText())).not.toBe(original);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('inspection uses exact cell drawings and preserves exports across views, sheets and overlays', async ({ page }) => {
  await open(page);
  await expect(page.locator('#preview-view')).toHaveValue('tags');
  await expect(page.locator('#preview .tag-preview')).toHaveCount(12);
  const before = await page.evaluate(() => ({
    svg: /** @type {any} */ (window).NameTags.exportSvgText(),
    result: JSON.stringify(/** @type {any} */ (window).NameTags.getResult()),
  }));
  const shapes = await page.locator('#preview svg').evaluateAll(svgs => svgs.flatMap(svg => [...svg.children].map(node => node.outerHTML)));
  const fits = await page.locator('#preview svg').evaluateAll(svgs => svgs.every(svg => {
    const view = /** @type {SVGSVGElement} */ (svg).viewBox.baseVal;
    return [...svg.children].every(node => {
      const b = /** @type {SVGGraphicsElement} */ (node).getBBox();
      return b.x > view.x && b.y > view.y && b.x + b.width < view.x + view.width && b.y + b.height < view.y + view.height;
    });
  }));
  expect(fits).toBe(true);
  await page.locator('#preview-view').selectOption('sheet');
  await expect(page.locator('#preview svg')).toHaveAttribute('viewBox', '0 0 2281.92 1248');
  const fullShapes = await page.locator('#preview svg > path, #preview svg > image').evaluateAll(nodes => nodes.map(node => node.outerHTML));
  expect(shapes).toEqual(fullShapes);
  await page.locator('#preview-view').selectOption('tags');
  await page.locator('.overlay summary').click();
  await page.locator('#overlay-file').setInputFiles(logo);
  await expect(page.locator('#preview-view')).toHaveValue('sheet');
  await expect(page.locator('#preview-view')).toBeDisabled();
  await expect(page.locator('#preview svg > image')).toHaveCount(1);
  await page.locator('#overlay-show').uncheck();
  await expect(page.locator('#preview-view')).toHaveValue('tags');
  expect(await page.evaluate(() => ({
    svg: /** @type {any} */ (window).NameTags.exportSvgText(),
    result: JSON.stringify(/** @type {any} */ (window).NameTags.getResult()),
  }))).toEqual(before);

  await page.evaluate(async () => {
    await /** @type {any} */ (window).NameTags.submit({ names: ['Ada Lovelace', 'Alan Turing', 'Grace Hopper'], decoration: 'none', tray: { page_in: [6, 3], grid: [2, 1], cell_in: [2.19, 1.22], spacing_in: [0.3, 0], first_center_in: [1.5, 1.5] } });
  });
  await expect(page.locator('#preview .tag-preview')).toHaveCount(2);
  await page.locator('#sheet-options input[value="1"]').check();
  await expect(page.locator('#preview .tag-preview')).toHaveCount(1);
  await expect(page.locator('#preview svg')).toHaveAttribute('aria-label', 'Cell 1: Grace Hopper; Sheet 2 of 2');
  await page.locator('#preview-view').selectOption('sheet');
  await page.locator('#generate').click();
  await expect(page.locator('#status')).toContainText('Done in');
  await expect(page.locator('#preview-view')).toHaveValue('sheet');
});

test('compact workspace gives the preview most desktop space and keeps phone controls reachable', async ({ page }) => {
  await open(page);
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(viewport);
    const preview = await page.locator('#preview').boundingBox();
    const names = await page.locator('.names-card').boundingBox();
    const design = await page.locator('.design-card').boundingBox();
    expect(preview && names && preview.width > names.width * 2.5).toBe(true);
    expect(design && design.y).toBeLessThan(500);
    await expect(page.locator('#downloads button')).toBeInViewport();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('link', { name: 'Preview ↓' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#sheets-heading')).toBeFocused();
  await expect(page.locator('#preview')).toBeInViewport();
  await page.locator('#preview').focus();
  await page.keyboard.press('PageDown');
  await expect.poll(() => page.locator('#preview').evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  for (const selector of ['#generate', '#preview-view', '#font', '#names']) {
    const height = await page.locator(selector).evaluate(element => element.getBoundingClientRect().height);
    expect(height).toBeGreaterThanOrEqual(44);
  }
  expect(await overflow(page)).toBe(0);
  await page.setViewportSize({ width: 844, height: 390 });
  expect(await overflow(page)).toBe(0);
});

test('short-name DNA failure preserves the previous export and explains explicit text-only recovery', async ({ page }) => {
  await open(page);
  await page.locator('#auto-generate').uncheck();
  const previous = await page.evaluate(() => /** @type {any} */ (window).NameTags.exportSvgText());
  await page.locator('#names').fill('Li Wu');
  for (const preset of ['original', 'balanced']) {
    await page.locator('#line-layout').selectOption(preset);
    await page.locator('#generate').click();
    await expect(page.locator('#issues')).toContainText('Decoration → None');
    await expect(page.locator('#stale')).toContainText('the last run failed');
    await expect(page.locator('#downloads button')).toHaveText('⚠ Out-of-date sheet SVG');
    expect(await page.evaluate(() => /** @type {any} */ (window).NameTags.exportSvgText())).toBe(previous);
    expect(await page.evaluate(() => /** @type {any} */ (window).NameTags.getResult().tags.some((/** @type {any} */ tag) => tag.name === 'Li Wu'))).toBe(false);
  }
  await page.locator('#decoration').selectOption('none');
  await page.locator('#generate').click();
  await expect(page.locator('#issues')).toBeHidden();
  await expect(page.locator('#stale')).toBeHidden();
  await expect(page.locator('#preview .tag-caption')).toHaveText(['Cell 1 · Li Wu']);
  await expect(page.locator('#downloads button')).toHaveText('Sheet SVG');
  const bounds = await page.locator('#preview svg').evaluate(svg => {
    const paths = [...svg.querySelectorAll('path')];
    const cell = paths[0].getBBox();
    return paths.slice(1).every(path => {
      const glyph = path.getBBox();
      return glyph.x >= cell.x && glyph.y >= cell.y && glyph.x + glyph.width <= cell.x + cell.width && glyph.y + glyph.height <= cell.y + cell.height;
    });
  });
  expect(bounds).toBe(true);
});

test('a tray file that is not a usable tray is reported and the tray in use stays', async ({ page }) => {
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  await page.locator('#tray-choice').selectOption('custom');
  await page.locator('#tray-file').setInputFiles(new URL('../examples/tray-4x3.json', import.meta.url).pathname);
  const summary = page.locator('#tray-summary');
  await expect(summary).toContainText('tray-4x3.json: 12 cells');
  const kept = await summary.textContent();
  for (const [name, text, problem] of [
    ['object.json', '{}', 'Tray (page_in): object.json: must be 2 positive numbers'],
    ['list.json', '[]', 'Tray: list.json: must be a tray object'],
    ['partial.json', '{"page_in":[6,3],"cell_in":[2,1],"grid":[2]}', 'Tray (grid): partial.json: must be 2 positive integers'],
    ['broken.json', '{"page_in":', 'Tray: broken.json is not valid JSON'],
  ]) {
    await page.locator('#tray-file').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(page.locator('#issues li').first()).toContainText(problem);
    await expect(page.locator('#tray-file')).toHaveAttribute('aria-invalid', 'true');
    await expect(summary).toHaveText(/** @type {string} */ (kept));
  }
  // later edits still update the summary, and the kept tray still runs
  await page.locator('#names').fill('Ada Lovelace\nAlan Turing');
  await expect(page.locator('#name-count')).toHaveText('2 names');
  expect(await page.evaluate(() => /** @type {any} */ (window).NameTags.getRequest().tray.grid)).toEqual([4, 3]);
  expect(errors).toEqual([]);
});

test('a request with a logo per name loads with its logos, and Generate runs it again', async ({ page }) => {
  await open(page);
  // a logo for all tags chosen earlier in the page must not outlive the loaded request
  await page.locator('#decoration').selectOption('logo');
  await page.locator('#logo-file').setInputFiles(logo);
  await expect(page.locator('#logo-status')).toHaveText('Logo loaded: test_logo.svg (image/svg+xml).');
  const loaded = await page.evaluate(async () => {
    const app = /** @type {any} */ (window).NameTags;
    const svg = (/** @type {string} */ body) => `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg">${body}</svg>`)}`;
    const square = svg('<rect width="10" height="10"/>');
    const disc = svg('<circle cx="5" cy="5" r="5"/>');
    const request = { names: [{ name: 'Ada Lovelace', logo: square }, { name: 'Ada Lovelace', logo: disc }, { name: 'Alan Turing', logo: disc }], decoration: 'logo' };
    const result = await app.submit(request);
    const back = app.getRequest();
    return { back: { names: back.names, file: back.logo.file }, square, disc, logos: result.tags.map((/** @type {any} */ t) => t.logo?.type ?? null) };
  });
  expect(loaded.back).toEqual({ names: [{ name: 'Ada Lovelace', logo: loaded.square }, { name: 'Ada Lovelace', logo: loaded.disc }, { name: 'Alan Turing', logo: loaded.disc }], file: null });
  expect(loaded.logos).toEqual(['svg', 'svg', 'svg']);
  await expect(page.locator('#logo-status')).toHaveText('No logo for all tags. 3 names have their own logo from the request.');
  // reordered, each name keeps its logo (the k-th "Ada Lovelace" the k-th one's), and a new name has none
  await page.locator('#names').fill('Alan Turing\nAda Lovelace\nGrace Hopper\nAda Lovelace');
  expect(await page.evaluate(() => /** @type {any} */ (window).NameTags.getRequest().names)).toEqual([{ name: 'Alan Turing', logo: loaded.disc }, { name: 'Ada Lovelace', logo: loaded.square }, 'Grace Hopper', { name: 'Ada Lovelace', logo: loaded.disc }]);
  await page.locator('#names').fill('Alan Turing\nAda Lovelace');
  await page.locator('#generate').click();
  await expect(page.locator('#status')).toContainText('Done in');
  await expect(page.locator('#issues')).toBeHidden();
});

test('auto-update uses the latest edit and keeps manual mode available', async ({page}) => {
  await open(page);
  await expect(page.locator('#auto-generate')).toBeChecked();
  await page.locator('#decoration').selectOption('none');
  await page.locator('#names').fill('First Name');
  await page.locator('#names').fill('Ada Lovelace');
  await expect(page.locator('#stale')).toBeHidden();
  await expect(page.locator('#preview .tag-caption')).toHaveText(['Cell 1 · Ada Lovelace']);
  await page.locator('#auto-generate').uncheck();
  await page.locator('#names').fill('Grace Hopper');
  await expect(page.locator('#stale')).toBeVisible();
  await page.locator('#auto-generate').check();
  await expect(page.locator('#preview .tag-caption')).toHaveText(['Cell 1 · Grace Hopper']);
});
