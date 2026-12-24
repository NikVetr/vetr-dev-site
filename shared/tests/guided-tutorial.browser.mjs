// node --test shared/tests/guided-tutorial.browser.mjs   (BROWSER_ENGINE=firefox or webkit, PLAYWRIGHT=<path>)
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../scripts/landing-art/browser.mjs';
import { APPS } from '../site-map.js';

const engine = /** @type {'chromium' | 'webkit' | 'firefox'} */ (process.env.BROWSER_ENGINE ?? 'chromium');

test('every interactive directory page can start its tutorial directly', async () => {
  const { page, errors, close } = await openPage('b64/', { engine });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const origin = new URL(page.url()).origin;
    for (const app of APPS) {
      for (const entry of [app, ...(app.pages ?? [])]) {
        if (entry.key === 'scientific-summary') continue; // Reference article.
        const query = ['agent-bar', 'rota'].includes(app.key) ? '?tour=1' : '?tutorial';
        await page.goto(origin + entry.path + query, { waitUntil: 'domcontentloaded' });
        const panel = page.locator('.tour-panel:visible');
        await panel.waitFor({ timeout: 15000 });
        assert.match(await panel.locator('.tour-panel-step').innerText(), /^Step 1 of \d+/, entry.path);
        if (await page.locator('.tutorial-guided').count()) {
          const cue = page.locator('[data-tour-target]');
          await cue.waitFor();
          assert.equal(await page.locator('.tour-step-reset[data-tour-target]').count(), 0, entry.path);
        }
        // Leaving during typesetting cancels font requests in WebKit. Check that
        // the actual preview is ready before navigating away from either editor.
        if (app.key === 'pocket-language-guide' && ['card', 'sheet'].includes(entry.key)) {
          await page.locator('.face svg').first().waitFor();
        }
        // Leaving during the example fetch aborts the grid load.
        if (entry.key === 'crossword') await page.locator('#grid-filled svg').waitFor();
        assert.deepEqual(errors, [], entry.path);
      }
    }
  } finally { await close(); }
});

test('a crossword example arriving after the tour opens unlocks Next without an edit', async () => {
  const { page, errors, close } = await openPage('b64/', { engine });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/heart-example.json', async (/** @type {{ continue(): Promise<void> }} */ route) => {
      await page.locator('#entries[data-tour-target]').waitFor();
      await route.continue();
    });
    await page.goto(new URL('/crossword/?tutorial', page.url()).href);
    await page.locator('#grid-filled svg').waitFor();
    await page.locator('[data-tour=next][data-tour-target]:enabled').click({ timeout: 5000 });
    await page.locator('#target-example[data-tour-target]').waitFor();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a failed crossword cannot unlock an older grid, and a late edit sends the learner back to Generate', async () => {
  const { page, errors, close } = await openPage('crossword/?tutorial', { engine });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('#result:visible').waitFor();
    const entries = page.locator('#entries'), next = page.locator('[data-tour=next]');
    await entries.fill('A : apple\nB : dog\nC : ink');
    await next.click();
    await page.locator('#target-none').click();
    await next.click();
    await page.locator('#generate').click();
    await page.locator('.tutorial-text', { hasText: 'letters in common' }).waitFor();
    assert.ok(await next.isDisabled());
    await entries.fill('A : apple\nB : pear\nC : peach');
    await page.locator('#generate').click();
    await next.click();
    await next.click();
    await page.locator('#export-svg[data-tour-target]').waitFor();
    await entries.fill('A : apple\nB : plum\nC : peach');
    await page.locator('#generate[data-tour-target]').waitFor();
    assert.match(await page.locator('.tour-panel-step').innerText(), /5 of 5/);
    await page.locator('#generate').click();
    await page.locator('#export-svg[data-tour-target]').waitFor();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

// Playwright exposes continuous touch gestures through Chromium's DevTools protocol.
const touch = engine === 'chromium';
test(`${touch ? 'touch' : 'mouse'} users can draw and reorder two plots without dragging the page`, async () => {
  const { page, errors, close } = await openPage('layout-gui/', { engine, width: 375, height: 667, touch });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(new URL('?tutorial', page.url()).href);
    const cdp = touch && await page.context().newCDPSession(page);
    const drag = async (x, y, dx, dy) => {
      if (!cdp) {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y + dy, { steps: 8 });
        await page.mouse.up();
        return;
      }
      for (let i = 0; i <= 6; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: x + i * dx / 6, y: y + i * dy / 6 }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    for (const start of [0.1, 0.5]) {
      await page.locator('#canvas[data-tour-target]').waitFor();
      const r = await page.locator('#canvas').boundingBox();
      await drag(r.x + r.width * start, r.y + r.height * .1, r.width * .2, r.height * .2);
      // Chromium can suppress a tap immediately following a synthetic swipe.
      const next = page.locator('[data-tour=next][data-tour-target]');
      if (touch) {
        await page.waitForTimeout(200);
        await next.tap();
      } else await next.click();
    }
    await page.locator('#legendList[data-tour-target]').waitFor();
    const numbers = page.locator('.legend-item .swatch');
    const coords = page.locator('.legend-item small');
    const before = await coords.allTextContents();
    assert.equal(before.length, 2);
    const a = await numbers.first().boundingBox(), b = await numbers.last().boundingBox();
    await drag(a.x + a.width / 2, a.y + a.height / 2, 0, b.y - a.y + b.height / 4);
    assert.deepEqual(await coords.allTextContents(), before.reverse());
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a guided step requires the app action, waits for Next, and can be retried without losing input', async () => {
  const { page, errors, close, buttonTab } = await openPage('pocket-language-guide/conversation.html?tutorial',
    { engine, width: 390, height: 844, touch: true });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const panel = page.locator('.tutorial-panel');
    const next = panel.locator('[data-tour="next"]');
    await panel.press('ArrowRight');
    assert.ok(await next.isDisabled());
    await panel.press(buttonTab);
    await panel.locator('.tutorial-jump:focus').waitFor();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#board-search[data-tour-target]:focus').count(), 1);
    await page.keyboard.press('Alt+j');
    assert.equal(await page.locator('.tutorial-panel:focus').count(), 1);
    await page.keyboard.press('Alt+j');
    await page.keyboard.press('Enter');
    await panel.locator('[data-tour="next"][data-tour-target]').waitFor();
    assert.equal(await panel.locator('.tour-panel-step').innerText(), 'Step 1 of 3');
    await next.tap();
    const input = page.locator('.board-search-input');
    await input.fill('zzzxnope');
    await page.locator('#board-grid.board-grid-results').waitFor({ state: 'attached' });
    assert.ok(await next.isDisabled());
    await input.fill('hello');
    await panel.locator('[data-tour="next"][data-tour-target]').waitFor();
    await panel.locator('.tour-step-reset').tap();
    assert.ok(await next.isDisabled());
    assert.equal(await input.inputValue(), 'hello');
    await input.fill('water');
    await next.tap();
    const phrase = page.locator('.board-cell[data-tour-target]');
    await phrase.waitFor();
    await page.waitForFunction(() => {
      const el = document.querySelector('.board-cell[data-tour-target]');
      const rect = el?.getBoundingClientRect();
      return rect && el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    });
    await panel.locator('[data-tour="back"]').tap();
    assert.ok(await next.isEnabled());
    await panel.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('[data-tour-target]').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
