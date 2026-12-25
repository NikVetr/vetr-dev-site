import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { nativeFixture } from './native-fixture.js';
import { pickReader } from './controls.js';

// The catalogues are held in the page's own routes, which a service worker would bypass.
test.use({ serviceWorkers: 'block' });

test('the latest reader language wins when an earlier choice finishes loading last', async ({ page }) => {
  /** @type {Map<string, () => void>} */
  const held = new Map();
  await page.route(/\/data\/i18n\/(ar|fr)\.json$/, async (route) => {
    const code = /(ar|fr)\.json$/.exec(route.request().url())?.[1] ?? '';
    await new Promise((resolve) => held.set(code, () => resolve(undefined)));
    await route.continue();
  });
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  await pickReader(page, 'العربية');
  await pickReader(page, 'Français');
  await expect.poll(() => held.size).toBe(2);
  held.get('fr')?.();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  const arabic = page.waitForEvent('requestfinished', (request) => request.url().endsWith('/data/i18n/ar.json'));
  held.get('ar')?.();
  await arabic;
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('.lang-picker-button').first()).toHaveText('Français');
  expect(await page.evaluate(() => localStorage.getItem('plg.reader'))).toMatch(/^"?fr"?$/);
});

test('the studio keeps the latest reader language when an earlier choice finishes loading last', async ({ page }) => {
  /** @type {Map<string, () => void>} */
  const held = new Map();
  await page.goto('/customize.html?target=zh-Hans&source=en');
  await expect(page.locator('#source')).toBeVisible();
  await page.route(/\/data\/i18n\/(fr|de)\.json$/, async (route) => {
    const code = /(fr|de)\.json$/.exec(route.request().url())?.[1] ?? '';
    await new Promise((resolve) => held.set(code, () => resolve(undefined)));
    await route.continue();
  });
  await page.selectOption('#source', 'fr');
  await expect.poll(() => held.has('fr')).toBe(true);
  await page.selectOption('#source', 'de');
  await expect.poll(() => held.has('de')).toBe(true);
  held.get('de')?.();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  const french = page.waitForEvent('requestfinished', (request) => request.url().endsWith('/data/i18n/fr.json'));
  held.get('fr')?.();
  await french;
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('#source')).toHaveValue('de');
  await expect(page).toHaveURL(/source=de/);
});

test('a delayed or failed switch keeps both cards and their exports separate', async ({ page }) => {
  await page.goto('/customize.html?target=es&source=en');
  await page.evaluate(() => {
    for (const [source, gloss] of [['en', 'My greeting'], ['fr', 'Mon bonjour']]) {
      localStorage.setItem('plg.edits.es__' + source, JSON.stringify({
        overrides: { 'social-basics.hello': { values: { gloss } } }, extras: [],
      }));
    }
    localStorage.setItem('plg.studio.es__fr', JSON.stringify({
      spec: { inkMode: 'mono' }, dpi: 300, finish: { mode: '', flip: 'short-edge' },
    }));
  });
  await page.reload();
  const row = page.locator('#tree li[data-concept="social-basics.hello"]');
  await expect(row).toContainText('My greeting');
  const records = () => page.evaluate(() => [
    localStorage.getItem('plg.edits.es__en'), localStorage.getItem('plg.edits.es__fr'),
    localStorage.getItem('plg.studio.es__fr'),
  ]);
  const before = await records();
  await page.route('**/data/i18n/de.json', route => route.abort());
  await page.selectOption('#source', 'de');
  await expect(page.locator('#reader-error')).toBeVisible();
  await expect(page.locator('#source')).toHaveValue('en');
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  await page.route('**/data/i18n/fr.json', async route => { await wait; await route.continue(); });
  const request = page.waitForRequest('**/data/i18n/fr.json');
  await page.selectOption('#source', 'fr');
  await request;
  for (const control of [row, page.locator('#csv-out'), page.locator('#pdf')]) {
    expect(await control.evaluate(node => Boolean(node.closest('[inert]')))).toBe(true);
  }
  await page.selectOption('#source', 'en');
  await expect(page.locator('#reader-error')).toBeHidden();
  await page.selectOption('#source', 'fr');
  release();
  await expect(page).toHaveURL(/source=fr/);
  await expect(row).toContainText('Mon bonjour');
  await expect(page.getByRole('radio', { name: 'Impression', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: 'Mono', exact: true })).toHaveAttribute('aria-checked', 'true');
  const download = page.waitForEvent('download');
  await page.click('#csv-out');
  const file = await download;
  expect(file.suggestedFilename()).toContain('es-fr.csv');
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv).toContain('Mon bonjour');
  expect(csv).not.toContain('My greeting');
  expect(await records()).toEqual(before);
  await row.locator('input[type=checkbox]').uncheck();
  await expect.poll(records).not.toEqual(before);
  await page.reload();
  await expect(row.locator('input[type=checkbox]')).not.toBeChecked();
  const [english, french, settings] = await records();
  expect(english).toBe(before[0]);
  expect(JSON.parse(french).overrides['social-basics.hello']).toMatchObject({
    values: { gloss: 'Mon bonjour' }, include: false,
  });
  expect(JSON.parse(settings)).toMatchObject({ spec: { inkMode: 'mono' }, dpi: 300 });
});

for (const native of [false, true]) {
  test('Studio retains a refused draft until retry in ' + (native ? 'Preferences' : 'localStorage'), async ({ page }) => {
    if (native) await nativeFixture(page);
    await page.goto('/customize.html?target=zh-Hans&source=en');
    await expect(page.locator('#counts')).toContainText('items');
    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith('plg.edits.') && !window.allowSave) throw new DOMException('Quota exceeded', 'QuotaExceededError');
        write.call(this, key, value);
      };
    });
    await page.locator('details.add-term summary').click();
    await page.fill('#add-script', '我住在北京饭店');
    await page.fill('#add-gloss', 'I am staying at the Beijing Hotel');
    await page.getByRole('button', { name: 'Add to the sheet' }).click();
    const warning = page.locator('#save-error');
    await expect(warning).toBeVisible();
    await page.click('#retry-save');
    await page.selectOption('#source', 'fr');
    await expect(page.locator('#source')).toHaveValue('en');
    await expect(warning).toBeVisible();
    await page.evaluate(() => { window.allowSave = true; });
    await page.click('#retry-save');
    await expect(warning).toBeHidden();
    await page.reload();
    await expect(page.locator('#tree')).toContainText('Beijing Hotel');
  });
}

test('Studio counts available concepts including those sharing a printed row', async ({ page }) => {
  await page.goto('/customize.html?target=es&source=en');
  await expect(page.locator('#printed-rows')).toContainText('printed rows');
  const social = page.locator('#tree > li').filter({ has: page.locator('[data-concept="social-basics.good-morning"]') });
  const n = await social.locator('.items li').count();
  expect(n).toBeGreaterThan(1);
  await expect(social.locator('.count')).toHaveText(n + '/' + n);
  const total = await page.locator('#tree .items li').count();
  await expect(page.locator('#counts')).toContainText('of ' + total + ' items');
  const greeting = social.locator('li[data-concept="social-basics.hello-polite"]');
  await greeting.locator('.item-edit-open').click();
  await expect(greeting.locator('input[id$="-gloss"]')).toHaveValue('Hello');
});
