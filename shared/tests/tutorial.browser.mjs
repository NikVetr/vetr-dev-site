// node --test shared/tests/tutorial.browser.mjs   (BROWSER_ENGINE=firefox or webkit, PLAYWRIGHT=<path>)
// The site's tutorials (shared/tutorial/): the first-visit offer is shown once per app while Tutorials is on, retreats
// when the visitor starts using the app, and returns when Tutorials is turned off and on again on the landing page;
// nothing of the guide rigs loads until the offer or a tutorial shows; and Travel Prompt's tutorial runs end to end
// with the keyboard, waiting for each task, with its guide hidden from assistive technology and at rest when idle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../scripts/landing-art/browser.mjs';

const engine = /** @type {'chromium' | 'webkit' | 'firefox'} */ (process.env.BROWSER_ENGINE ?? 'chromium');
const offered = (/** @type {any} */ page) => page.evaluate(() => JSON.parse(localStorage.getItem('vetr:tutorials-offered') ?? '[]'));
const rigLoaded = (/** @type {any} */ page) => page.evaluate(() => document.querySelectorAll('script[src*="/guide-rig/"]').length);

test('the offer: once per app while Tutorials is on, gone when the visitor gets busy, back after the switch', async () => {
  const app = await openPage('travel-prompt/', { engine });
  const { page } = app;
  try {
    // Under automation an offer needs Tutorials explicitly on; without it nothing of the rig loads.
    assert.equal(await page.locator('.tutorial-offer').count(), 0);
    assert.equal(await rigLoaded(page), 0, 'no rig without an offer');

    await page.evaluate(() => localStorage.setItem('vetr:tutorials', 'on'));
    await page.reload();
    const bubble = page.locator('.tutorial-offer-bubble');
    await bubble.waitFor({ state: 'visible' });
    assert.equal(await page.locator('.tutorial-offer').getAttribute('aria-label'), 'Tutorial for Travel Prompt');
    assert.equal(await page.locator('.tutorial-offer-head').getAttribute('aria-hidden'), 'true');
    assert.deepEqual(await offered(page), ['travel-prompt']);
    // Pipsqueak (Everyday tools) peeks in; once it holds still, no frame is scheduled.
    await page.waitForFunction(() => /** @type {any} */ (window).GuideRig?.scheduledPlayers === 0);
    assert.ok(await rigLoaded(page) > 0);
    assert.equal(await page.evaluate(() => document.querySelectorAll('script[src*="/guide-rig/monte.js"], script[src*="/guide-rig/carlo.js"]').length), 0, 'only Pipsqueak loads');

    // Using the app dismisses the question and leaves a quiet corner guide.
    await page.locator('#place').click();
    await page.locator('.tutorial-offer-trigger').waitFor();
    assert.equal(await page.locator('.tutorial-offer-bubble').isVisible(), false);
    assert.equal(await page.locator('.tutorial-panel').count(), 0);

    // Offered once: a returning visitor is not asked again.
    await page.reload();
    await page.locator('.tutorial-offer-trigger').waitFor();
    assert.equal(await bubble.isVisible(), false);

    // Turning Tutorials off and on again on the landing page lets the app offer once more.
    const root = new URL('/', page.url()).href;
    await page.goto(root);
    const toggle = page.locator('#tutorials-toggle');
    assert.equal(await toggle.getAttribute('role'), 'switch');
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-checked'), 'false');
    await page.goto(`${root}travel-prompt/`);
    await page.waitForTimeout(1500);
    assert.equal(await page.locator('.tutorial-offer').count(), 0, 'Tutorials off: no offer');
    await page.goto(root);
    await page.locator('label[for="tutorials-toggle"]').click();
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    assert.deepEqual(await offered(page), []);
    await page.goto(`${root}travel-prompt/`);
    await bubble.waitFor({ state: 'visible' });

    // No retreats; Yes starts the tutorial, from the keyboard too.
    await page.locator('.tutorial-offer [data-answer="no"]').focus();
    await page.keyboard.press('Shift+' + app.buttonTab);
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-answer')), 'yes');
    await page.keyboard.press('Enter');
    // Sample the painted animal while its paw is moving the real panel.
    const floorError = await page.waitForFunction(() => {
      const canvas = document.querySelector('.tutorial-entrance[data-action="pull"] canvas');
      if (!canvas) return false;
      const panel = document.querySelector('.tutorial-panel').getBoundingClientRect();
      if (panel.left > innerWidth - 30) return false;
      const { width, height } = canvas;
      const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
      let pixel = width * height - 1;
      while (pixel >= 0 && pixels[pixel * 4 + 3] < 48) pixel--;
      if (pixel < 0) return false;
      const r = canvas.getBoundingClientRect();
      return { delta: r.top + (Math.floor(pixel / width) + 1) * r.height / height - panel.bottom };
    });
    assert.ok(Math.abs((await floorError.jsonValue()).delta) <= 2, 'the soles and the bottom of the panel line up');
    await page.locator('.tutorial-entrance[data-action="return"]').waitFor({ state: 'attached' });
    await page.locator('.tutorial-panel').waitFor({ state: 'visible' });
    await page.locator('.tutorial-offer').waitFor({ state: 'detached' });
    assert.equal(await page.locator('.tour-panel-step').innerText(), 'Step 1 of 5');
    await page.locator('[data-tour=end]').click();
    const corner = page.getByRole('button', { name: 'Ask Pipsqueak about the tutorial' });
    await corner.click();
    await page.locator('[data-answer=yes]').click();
    await page.locator('.tutorial-entrance[data-action=pull]').waitFor();
    await page.waitForFunction(() => !document.querySelector('.tutorial-entrance'));
    assert.equal(await page.locator('.tour-panel-step').innerText(), 'Step 1 of 5');
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('the offer under reduced motion: the head and bubble appear at once and leave on No', async () => {
  const app = await openPage('crossword/', { engine });
  const { page } = app;
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => localStorage.setItem('vetr:tutorials', 'on'));
    await page.reload();
    await page.locator('.tutorial-offer-bubble').waitFor({ state: 'visible' });
    // Carlo (Art) is already in place: nothing animated to get there.
    assert.equal(await page.evaluate(() => /** @type {any} */ (window).GuideRig.scheduledPlayers), 0);
    assert.ok(await page.evaluate(() => document.querySelector('script[src*="/guide-rig/carlo.js"]') !== null));
    await page.locator('.tutorial-offer [data-answer="no"]').click();
    await page.locator('.tutorial-offer-trigger').waitFor();
    assert.equal(await page.locator('.tutorial-offer-bubble').isVisible(), false);
    assert.equal(await page.locator('.tutorial-panel').count(), 0);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('the site\'s Animations switch overrides the device: on, the guide peeks in animated under reduced motion', async () => {
  const app = await openPage('crossword/', { engine });
  const { page } = app;
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { localStorage.setItem('vetr:tutorials', 'on'); localStorage.setItem('vetr-preview-motion', 'on'); });
    await page.reload();
    await page.waitForFunction(() => /** @type {any} */ (window).GuideRig?.scheduledPlayers > 0, null, { timeout: 5000 });
    await page.locator('.tutorial-offer-bubble').waitFor({ state: 'visible' });
    await page.locator('[data-answer="no"]').click();
    await page.locator('.tutorial-offer-head [aria-label*="Hide behind"]').waitFor();
    await page.locator('.tutorial-offer-trigger').waitFor();
    assert.equal(await page.locator('.tour-panel').count(), 0);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('Travel Prompt tutorial: each task, Back and Next, the keyboard, and a settled guide', async () => {
  const app = await openPage('travel-prompt/?tutorial', { engine });
  const { page } = app;
  try {
    const state = () => page.evaluate(() => /** @type {any} */ (window).vetrTutorial.state());
    const panel = page.locator('.tutorial-panel');
    await panel.waitFor({ state: 'visible' });
    assert.equal(await panel.getAttribute('role'), 'dialog');
    assert.equal(await panel.getAttribute('aria-label'), 'Tutorial: Travel Prompt');
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('tutorial-panel')), true, 'the panel takes focus');
    // Step 1 is already done: Find a table is the open request.
    await page.locator('.tutorial-done', { hasText: 'Find a table is selected.' }).waitFor();
    assert.equal(await page.locator('[data-tour="next"]').evaluate((b) => b.classList.contains('primary')), true);

    // The previous step checks clicks on the next frame, including a click on Next itself.
    await page.locator('[data-tour="next"]').click();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal((await state()).step, 1);
    assert.equal((await state()).done, false);
    assert.equal(await page.locator('.tutorial-done').innerText(), '');
    await page.locator('#place').fill('Lisbon, Alfama');
    await page.locator('.tutorial-done', { hasText: 'The place is in your brief.' }).waitFor();

    // Wait for the new peek to land. A visible canvas during the glide can still be the departing guide.
    await page.locator('.tutorial-layer .tour-pet:not([hidden])').waitFor();
    const peekHost = page.locator('.tutorial-layer .tour-peek:not([hidden])');
    assert.equal(await peekHost.getAttribute('aria-hidden'), 'true');
    assert.equal(await peekHost.evaluate((el) => getComputedStyle(el).pointerEvents), 'none');
    assert.ok(['top', 'right', 'bottom', 'left'].includes((await state()).peek));

    await page.locator('[data-tour="next"]').click();
    await page.locator('#budget').fill('30 EUR');
    await page.locator('.tutorial-done', { hasText: 'Added.' }).waitFor();
    // Back keeps what was done.
    await page.locator('[data-tour="back"]').click();
    assert.equal((await state()).step, 1);
    await page.locator('[data-tour="next"]').click();
    await page.locator('[data-tour="next"]').click();
    assert.equal((await state()).step, 3);
    await page.locator('#results').fill('6');
    await page.locator('.tutorial-done', { hasText: 'that many' }).waitFor();
    assert.match(await page.locator('#prompt').inputValue(), /Lisbon, Alfama/);

    await page.locator('[data-tour="next"]').click();
    assert.equal(await page.locator('[data-tour="next"]').isDisabled(), true, 'no Next on the last step');
    assert.equal(await page.locator('[data-tour="end"]').innerText(), 'Done');
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true,
      value: { writeText: () => Promise.reject(new Error('Clipboard access denied')) } }));
    await page.locator('#copy').click();
    await page.locator('#output-status', { hasText: 'Prompt selected.' }).waitFor();
    assert.equal((await state()).done, false);
    await page.evaluate(() => { navigator.clipboard.writeText = async () => {}; });
    await page.locator('#copy').click();
    await page.locator('.tutorial-done', { hasText: 'Copied.' }).waitFor();

    // At rest the guide schedules no frames.
    await page.waitForFunction(() => /** @type {any} */ (window).GuideRig.scheduledPlayers === 0, null, { timeout: 10000 });

    // Restart goes back to step 1; Escape in the panel ends it and returns focus to where it was.
    await page.locator('[data-tour="replay"]').click();
    assert.equal((await state()).step, 0);
    await panel.focus();
    await page.keyboard.press('Escape');
    await page.locator('.tutorial-layer').waitFor({ state: 'hidden' });
    assert.equal((await state()).active, false);
    assert.equal(await page.locator('.tutorial-layer .tour-peek:not([hidden])').count(), 0);

    // The header's Tutorial button starts it again.
    await page.locator('[data-tutorial-start]').click();
    await panel.waitFor({ state: 'visible' });
    assert.equal((await state()).step, 0);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('a restarted step ignores its queued completion, and only a successful share completes the final step', async () => {
  const app = await openPage('travel-prompt/?tutorial', { engine });
  const { page } = app;
  try {
    await page.addInitScript(() => Object.defineProperty(navigator, 'share', { configurable: true,
      value: async () => { throw new DOMException('Canceled', 'AbortError'); } }));
    await page.reload();
    await page.locator('.tutorial-panel').waitFor();
    await page.evaluate(async () => {
      const tour = /** @type {any} */ (window).vetrTutorial;
      await tour.go(3);
      document.querySelector('#results').dispatchEvent(new Event('input', { bubbles: true }));
      await tour.start(3);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const done = () => page.locator('.tutorial-done').textContent();
    assert.equal(await done(), '');
    await page.evaluate(() => /** @type {any} */ (window).vetrTutorial.go(4));
    await page.locator('#share').click();
    await page.locator('#output-status', { hasText: 'Sharing canceled.' }).waitFor();
    assert.equal(await done(), '');
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: async () => {} }));
    await page.locator('#share').click();
    await page.locator('.tutorial-done', { hasText: 'Shared.' }).waitFor();
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('Monte retracts during the Agent Bar panel’s vertical glide and peeks after landing', async () => {
  const app = await openPage('agent-bar/?tour', { engine, width: 1280, height: 860 });
  const { page } = app;
  try {
    await page.evaluate(() => {
      window.AgentBarDemo.pause();
      window.AgentBarDemo.tour.go(3);
    });
    const unit = page.locator('#tour .tour-unit');
    const visible = unit.locator('.tour-peek:not([hidden])');
    await visible.waitFor();
    await page.waitForFunction(() => !document.querySelector('#tour .tour-unit').getAnimations().length && !window.GuideRig.scheduledPlayers);
    const departure = await visible.getAttribute('data-edge');
    await page.evaluate(() => window.AgentBarDemo.tour.go(4));
    // Hold the actual panel animation partway through. The guide runs on its own canvas clock.
    const travel = await page.waitForFunction(() => {
      const glide = document.querySelector('#tour .tour-unit').getAnimations()[0];
      if (!glide) return false;
      const frames = glide.effect.getKeyframes();
      const dy = Math.abs(new DOMMatrix(frames[0].transform).m42 - new DOMMatrix(frames.at(-1).transform).m42);
      glide.pause();
      return dy;
    });
    assert.ok(await travel.jsonValue() > 100, 'step 5 moves the panel vertically');
    assert.equal(await visible.getAttribute('data-edge'), departure);
    assert.match(await visible.getAttribute('aria-label'), /Hide behind/);
    await visible.waitFor({ state: 'hidden' });
    await page.waitForTimeout(550); // Agent Bar rechecks placement every 500 ms, including during a glide.
    assert.equal(await visible.count(), 0);
    await unit.evaluate((el) => el.getAnimations()[0].finish());
    await visible.waitFor();
    assert.match(await visible.getAttribute('aria-label'), /Peek/);

    // Reverse course while the entrance is running, then immediately return to step 5.
    await page.locator('[data-tour="back"]').click();
    await page.evaluate(() => window.AgentBarDemo.tour.go(4));
    await page.waitForFunction(() => !document.querySelector('#tour .tour-unit').getAnimations().length && !window.GuideRig.scheduledPlayers);
    assert.equal(await visible.count(), 1);
    assert.equal(await visible.getAttribute('data-edge'), await page.evaluate(() => window.AgentBarDemo.tour.state().peek));
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('Monte can point from a settled peek and then rest on the same edge', async () => {
  const app = await openPage('agent-bar/?tour', { engine, width: 1280, height: 860 });
  const { page } = app;
  try {
    await page.evaluate(() => { window.AgentBarDemo.pause(); window.AgentBarDemo.tour.go(4); });
    const paw = page.locator('.tour-peek:not([hidden])[aria-label*="Point "]');
    await paw.waitFor({ timeout: 8000 });
    const edge = await paw.getAttribute('data-edge');
    assert.equal(await page.locator('.tour-peek:not([hidden])').count(), 1);
    await page.waitForFunction(() => !window.GuideRig.scheduledPlayers);
    assert.equal(await page.locator('.tour-peek:not([hidden])').getAttribute('data-edge'), edge);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('invite Monte out, drag the panel down from its rim, and pull it back out on replay', async () => {
  const app = await openPage('rota/?tour=1', { engine, width: 1280, height: 860 });
  const { page } = app;
  try {
    const pet = page.getByRole('button', { name: 'Pet Monte' });
    await pet.waitFor();
    // Hit the exposed head with real pointer events. Transparent canvas around it passes through.
    const hit = () => pet.evaluate(button => {
      const box = button.getBoundingClientRect();
      for (let y = box.top; y < box.bottom; y += 3) {
        for (let x = box.left; x < box.right; x += 3) {
          if ([[-2,0],[2,0],[0,-2],[0,2]].every(([dx, dy]) => document.elementFromPoint(x+dx, y+dy) === button)) return { x, y };
        }
      }
    });
    const head = await hit();
    assert.ok(head, 'the exposed guide is clickable');
    const action = label => page.locator(`.tour-peek:not([hidden])[aria-label*="${label}"]`).waitFor();
    await page.mouse.click(head.x, head.y, { button: 'middle' });
    await action('Offer a hint');
    await page.mouse.click(head.x, head.y);
    const outside = page.locator('.tour-pet[aria-expanded="true"]');
    await outside.waitFor();
    await action('A little greeting');
    const body = await hit();
    assert.ok(body, 'the fully emerged guide is clickable');
    await page.mouse.click(body.x, body.y);
    await action('Climb back to the peek');
    await page.locator('.tour-pet[aria-expanded="false"]').waitFor();
    await page.mouse.dblclick(head.x, head.y);
    await outside.waitFor();
    await page.locator('.tour-pet[aria-expanded="false"]').waitFor();

    await page.locator('[data-tour="end"]').click();
    await action('Flip into a hanging hold');
    await page.locator('.tour-departure[data-action="drag-down"]').waitFor();
    const positions = () => page.evaluate(() => {
      const panel = document.querySelector('.tour-panel').getBoundingClientRect();
      const cat = document.querySelector('.tour-peek[data-edge="bottom"]').getBoundingClientRect();
      return { panel: panel.bottom, cat: cat.top };
    });
    const from = await positions();
    await page.waitForFunction(y => document.querySelector('.tour-panel').getBoundingClientRect().bottom > y + 30, from.panel);
    const to = await positions();
    assert.ok(Math.abs((to.cat - from.cat) - (to.panel - from.panel)) < 1, 'the hanging guide travels with the rim');
    await page.locator('#guide').waitFor({ state: 'hidden' });
    await page.locator('#tour-button').click();
    await page.locator('.tutorial-offer-head canvas').waitFor();
    assert.equal(await page.locator('.bubble').evaluate(el => getComputedStyle(el).opacity), '0');
    for (const phase of ['pull', 'return']) await page.locator(`.tutorial-entrance[data-action="${phase}"]`).waitFor();
    await pet.waitFor();
    assert.equal(await page.locator('.bubble-title').innerText(), 'Hello');
    assert.equal(await page.locator('.tutorial-offer, .tutorial-entrance').count(), 0);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('restarting during the downward exit restores one usable panel', async () => {
  const app = await openPage('rota/?tour=1', { engine, width: 390, height: 844, touch: true });
  const { page } = app;
  try {
    const pet = page.getByRole('button', { name: 'Pet Monte' });
    await pet.waitFor();
    await pet.focus();
    await page.keyboard.press('Space');
    await page.locator('.tour-pet[aria-expanded="true"]').waitFor();
    await page.locator('[data-tour="end"]').click();
    await page.locator('.tour-departure[data-action="drag-down"]').waitFor();
    await page.evaluate(() => window.RotaDemo.tour.start(0));
    await page.locator('.tutorial-offer-head canvas').waitFor();
    await pet.waitFor();
    assert.equal(await page.locator('.tour-departure, .tour-unit[inert]').count(), 0);
    assert.equal(await page.locator('.tour-unit:not([hidden])').count(), 1);
    await page.locator('[data-tour="next"]').click();
    assert.equal(await page.locator('.bubble-title').innerText(), 'Inspect the pool');
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('a settled guide cues two consecutive steps, rests for one, and can point again', { timeout: 30000 }, async () => {
  const app = await openPage('travel-prompt/', { engine });
  try {
    const cues = await app.page.evaluate(async () => {
      const { createPeekGuide } = await import('/shared/tutorial/peek.js');
      const panel = document.createElement('div');
      panel.style.cssText = 'position: fixed; left: 30%; top: 30%';
      document.body.append(panel);
      const guide = createPeekGuide(panel, 'pipsqueak');
      const geometry = await guide.ready;
      const [edge, shape] = Object.entries(geometry).find(([, g]) => g.points.length);
      const paw = shape.points[0];
      const spot = { edge, x: 0, y: 0, point: paw.action };
      const target = { x: paw.x + 100 * paw.dx, y: paw.y + 100 * paw.dy };
      const counts = [];
      let count = 0;
      for (let step = 0; step < 4; step++) {
        guide.setStep(step);
        await guide.show(spot, target, 0, 0);
        const host = panel.querySelector('.tour-peek:not([hidden])');
        const settle = () => new Promise(resolve => requestAnimationFrame(resolve));
        await settle();
        if (host.getAttribute('aria-label').includes('Point ')) count++;
        while (window.GuideRig.scheduledPlayers) await settle();
        // Layout can report the same target many times during one visit.
        await guide.show(spot, target);
        await settle();
        if (host.getAttribute('aria-label').includes('Point ')) count++;
        counts.push(count);
      }
      guide.reset();
      return counts;
    });
    assert.deepEqual(cues, [1, 2, 2, 3]);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});
