// node --test shared/tests/guided-tutorial.browser.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../scripts/landing-art/browser.mjs';
import { APPS } from '../site-map.js';

test('every interactive directory page can start its tutorial directly', async () => {
  const { page, errors, close } = await openPage('b64/');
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
        assert.deepEqual(errors, [], entry.path);
      }
    }
  } finally { await close(); }
});

test('a guided step requires the app action, waits for Next, and can be retried without losing input', async () => {
  const { page, errors, close } = await openPage('pocket-language-guide/conversation.html?tutorial',
    { width: 390, height: 844, touch: true });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const panel = page.locator('.tutorial-panel');
    const next = panel.locator('[data-tour="next"]');
    await panel.press('ArrowRight');
    assert.ok(await next.isDisabled());
    await page.locator('#board-search[data-tour-target]').tap();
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
