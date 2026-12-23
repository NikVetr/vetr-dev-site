import assert from 'node:assert/strict';
import { openPage } from '../../scripts/landing-art/browser.mjs';

const run = await openPage('motrpac-alphabet/?tutorial', { width: 390, height: 844, touch: true });
try {
  const { page, errors } = run;
  const next = page.locator('[data-tour="next"]');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('[data-letter="B"] .letter-preview-button[data-tour-target]').tap();
  await next.tap();
  await page.locator('#letter-variant').selectOption({ index: 1 });
  await next.tap();
  assert.ok(await next.isDisabled());
  // Selecting a piece replaces the SVG path before a click can fire.
  await page.locator('#shape-layer[data-tour-target] g').first().locator('path').last().tap();
  await next.tap();
  assert.ok(await page.locator('#shape-x').isEnabled());
  await page.locator('#style-swatches .swatch:not(.active)').first().tap();
  await next.tap();
  await page.locator('[data-tour="end"]').tap();

  await page.goto(new URL('mattlab/?tutorial', page.url()).href);
  await page.locator('#nextGlyph[data-tour-target]').tap();
  await next.tap();
  await page.locator('#paletteGrid .swatch').first().tap();
  await next.tap();
  await page.locator('label:has(#showLabels)').tap();
  await next.tap();
  const piece = page.locator('#artworkHost [data-face]').first();
  const before = await piece.getAttribute('fill');
  await piece.tap();
  await page.locator('[data-tour="next"]:enabled').waitFor();
  const after = await piece.getAttribute('fill');
  assert.notEqual(after, before);
  await page.locator('.tour-step-reset').tap();
  assert.ok(await next.isDisabled());
  assert.equal(await piece.getAttribute('fill'), after, 'Reset keeps the draft');
  await piece.tap();
  await next.tap();
  await page.locator('[data-tour="end"]').tap();
  assert.deepEqual(errors, []);
} finally {
  await run.close();
}
