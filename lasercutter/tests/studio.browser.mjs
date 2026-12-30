import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { openPage } from '../../scripts/landing-art/browser.mjs';

test('gallery previews respond to keyboard focus and respect reduced motion', async () => {
  const { page, errors, close } = await openPage('lasercutter/');
  try {
    const cards = page.locator('.project-card');
    assert.equal(await cards.count(), 3);
    for (const card of await cards.all()) {
      await card.focus();
      await card.locator('.card-art[data-playing] > svg').waitFor({ timeout: 5000 });
      assert.equal(await page.locator('.card-art[data-playing]').count(), 1);
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('.card-art[data-playing]').waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});

test('separate, lay out and save the sculpture, then return to it and export a batch', async () => {
  const { page, errors, close } = await openPage('b64/');
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(new URL('/lasercutter/logo/?tutorial', page.url()).href);
    page.setDefaultTimeout(10000);
    const studio = () => page.evaluate(() => /** @type {any} */ (window).LogoWorkshop.getState());
    const next = page.locator('[data-tour="next"]');
    await page.locator('[data-view="exploded"][data-tour-target]').click();
    await next.click();
    await page.locator('#explode[data-tour-target]').fill('50');
    await next.click();
    await page.locator('[data-view="layout"][data-tour-target]').click();
    await next.click();
    await page.locator('#make-svgs[data-tour-target]').waitFor();
    await page.locator('[data-tour="end"]').click();
    assert.equal((await studio()).view, 'layout');
    const [save] = await Promise.all([page.waitForEvent('download'), page.locator('#save-setup').click()]);
    const path = await save.path();
    const setup = JSON.parse(await readFile(path, 'utf8'));
    assert.equal(setup.state.view, 'layout');
    await page.locator('[data-logo="motrpac"]').click();
    assert.equal((await studio()).logo, 'motrpac');
    await page.locator('#setup-file').setInputFiles(path);
    await page.waitForFunction(() => /** @type {any} */ (window).LogoWorkshop.getState().logo === 'rp');
    assert.equal((await studio()).view, 'layout');
    await page.locator('#make-svgs').click();
    await page.locator('#fab-add-design').click();
    await page.locator('#fab-pack').click();
    const download = page.locator('#fab-download:enabled');
    await download.waitFor({ timeout: 45000 });
    const report = await page.evaluate(() => {
      const f = /** @type {any} */ (window).LogoWorkshop.fabrication;
      const svgs = f.getFiles().filter((file) => file.name.endsWith('.svg'));
      return {
        valid:
          svgs.length > 0 &&
          svgs.every(
            (file) => new DOMParser().parseFromString(file.text, 'image/svg+xml').documentElement.localName === 'svg',
          ),
        missing: f.getResult().unplaced.length,
      };
    });
    assert.ok(report.valid);
    if (report.missing) assert.match(await download.innerText(), /partial/i);
    const [zip] = await Promise.all([page.waitForEvent('download'), download.click()]);
    assert.match(zip.suggestedFilename(), /\.zip$/);
    assert.equal((await readFile(await zip.path())).readUInt32LE(0), 0x04034b50);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
