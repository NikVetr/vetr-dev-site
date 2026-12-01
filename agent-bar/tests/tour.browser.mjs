// Walk the same controls a visitor uses. Repeat with a damaged demo to check each step's recovery.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openPage } from '../../scripts/landing-art/browser.mjs';

for (const resetEachStep of [false, true]) {
  test(resetEachStep ? 'restore the prerequisites of every tour step on a phone' : 'complete the Agent Bar tour at the visitor’s pace', async () => {
    const app = await openPage('agent-bar/?tour', { engine: process.env.BROWSER_ENGINE || 'chromium', width: resetEachStep ? 390 : 1440, height: 900, touch: resetEachStep });
    const { page } = app;
    page.setDefaultTimeout(8000);
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.evaluate(() => window.AgentBarDemo.pause());
      const next = page.locator('[data-tour="next"]');
      const reset = page.getByRole('button', { name: 'Reset step' });
      const chats = page.locator('.tracker-bar-chats');
      const activate = locator => resetEachStep ? locator.tap() : locator.click();
      const marked = async locator => {
        const active = page.locator('[data-tour-target]');
        await locator.and(active).waitFor();
        // The demo redraws controls between frames. Measure the currently attached target.
        await page.waitForFunction(() => {
          const el = document.querySelector('[data-tour-target]');
          return el && getComputedStyle(el).outlineColor === 'rgb(244, 195, 106)';
        });
      };
      const click = async locator => {
        await marked(locator);
        await activate(locator);
      };
      const suggestion = page.locator('.window.front .suggest').first();
      for (let i = 0; i < 11; i++) {
        await page.waitForFunction(i => document.querySelector('.tour-panel-step').textContent === 'Step ' + (i + 1) + ' of 12', i);
        if (resetEachStep) {
          await page.evaluate(() => {
            const demo = window.AgentBarDemo;
            demo.sim.acknowledge(demo.sim.state.rows.map(r => r.key));
            demo.sim.setting('focusedClick', 'place');
            demo.open('info');
          });
          await activate(reset);
        }
        assert.ok(await next.isDisabled(), 'Next is disabled at the start of step ' + (i + 1));
        switch (i) {
          case 0: {
            const position = () => page.locator('.tour-unit').evaluate(el => getComputedStyle(el).transform);
            const from = await position();
            await click(chats);
            await page.evaluate(() => window.AgentBarDemo.tick(2));
            await page.waitForTimeout(650);
            assert.equal(await position(), from, 'opening Chats and ticking the demo keep the panel in place');
            break;
          }
          case 1: await click(page.locator('[data-fid="quick-sampler-study"]')); break;
          case 2:
            await click(chats);
            await click(page.locator('.tracker-conversation[data-act="row"][data-key^="claude:5b1c"]'));
            break;
          case 3: await click(page.locator('.tracker-quick-bubble').first()); break;
          case 4: await click(suggestion); break;
          case 5: await click(page.locator('[data-part="queues"]')); break;
          case 6:
            await click(page.getByRole('tab', { name: 'History' }));
            await marked(page.locator('.tracker-search'));
            await page.locator('.tracker-search').fill('wrong words');
            assert.ok(await next.isDisabled());
            await page.locator('.tracker-search').fill('warmup step');
            break;
          case 7: await click(page.locator('[data-act="context"]').first()); break;
          case 8: await click(page.getByRole('button', { name: 'Next match' })); break;
          case 9:
            await click(page.getByRole('button', { name: 'Allow', exact: true }));
            assert.ok(await next.isDisabled(), 'the QC step needs the note to have arrived');
            await page.evaluate(() => window.AgentBarDemo.tick(8));
            break;
          case 10:
            await click(page.locator('[data-win="terminal:4417"] .suggest').first());
            break;
        }
        assert.ok(await next.isEnabled(), 'the requested action unlocks step ' + (i + 1));
        assert.equal(await page.evaluate(() => window.AgentBarDemo.tour.state().step), i);
        await click(next);
      }
      await marked(page.getByRole('button', { name: 'Done', exact: true }));
      assert.ok(await next.isDisabled());
      assert.deepEqual(app.errors, []);
    } finally { await app.close(); }
  });
}
