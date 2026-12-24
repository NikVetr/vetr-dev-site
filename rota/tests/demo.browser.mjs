// node --test rota/tests/demo.browser.mjs   (BROWSER_ENGINE=webkit for WebKit; PLAYWRIGHT=<path>)
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from '../../scripts/landing-art/browser.mjs';
import { sampleGlide } from '../../shared/tour-guide/glide-check.mjs';

/** Whether the tour panel sits beside a window: within reach of it, not over it. (Monte stands on the panel's edge,
 * or stays out of sight where it would cover text or a control; shared/tests/guide-placement.browser.mjs checks that.) */
const beside = (/** @type {any} */ page, /** @type {string} */ selector) => page.evaluate((sel) => {
  const p = document.querySelector('.bubble').getBoundingClientRect(), t = document.querySelector(sel).getBoundingClientRect();
  const overlaps = (d) => p.left < t.right + d && t.left < p.right + d && p.top < t.bottom + d && t.top < p.bottom + d;
  return overlaps(80) && !overlaps(0);
}, selector);

const engine = /** @type {'chromium' | 'webkit' | 'firefox'} */ (process.env.BROWSER_ENGINE ?? 'chromium');
const SUBMIT_A = 'rota submit --model_dir /srv/cluster/projects/my-analysis --queue a.txt --project my-analysis --run_name A --cpu_units_per_job 1 --memory_mib_per_job 1024';

test('the tour verifies both pilot results and audits the queue actually affected by a slow cable pull', async () => {
  const app = await openPage('rota/?tour=1', { engine });
  try {
    const report = await app.page.evaluate(async () => {
      const d = /** @type {any} */ (window).RotaDemo;
      const c = await import(new URL('/rota/ui/commands.js', location.href).href);
      d.setClock(false);
      const reaction = () => document.querySelector('.bubble-reaction').textContent;
      const run = (step, command) => {
        d.tour.go(step - 1);
        if (d.run(command).code !== 0) throw new Error(command);
        return reaction();
      };
      const batch = name => c.latest(d.world, name).batchDir;
      const prepared = run(4, c.PREPARE);
      const printed = run(4, 'cat "$project/queues/jobs.txt"');
      run(5, c.PILOT_SUBMIT);
      d.advance(12);
      const one = run(6, 'cat "$project/results/3.txt"');
      const both = run(6, 'cat "$project/results/3.txt" "$project/results/7.txt"');
      run(7, c.SUBMIT_A);
      d.advance(100);
      run(8, c.SUBMIT_B);
      d.advance(100);
      run(9, 'rota set-priority --batch_dir ' + batch('B') + ' --schedule_priority 90');
      d.advance(100);
      const paused = run(10, 'rota pause --batch_dir ' + batch('A'));
      d.advance(100);
      run(11, 'rota resume --batch_dir ' + batch('A'));
      d.advance(100);
      run(12, c.SUBMIT_C(d.world));
      d.advance(100);
      d.tour.go(12);
      d.cable(false);
      d.advance(54);
      d.tour.go(15);
      d.cable(true);
      const affected = reaction();
      d.tour.go(16);
      const suggested = document.querySelector('.bubble-commands .suggest:last-child')?.textContent;
      const attempt = command => [d.run(command).code, reaction()];
      return { prepared, printed, one, both, paused, affected, suggested,
        failed: attempt('rota reconcile'), wrong: attempt(suggested.replace('b.txt', 'a.txt')),
        good: attempt(suggested), premature: attempt(suggested + ' --rerun_missing') };
    });
    assert.equal(report.prepared, '');
    assert.match(report.printed, /job ID/);
    assert.equal(report.one, '');
    assert.match(report.both, /9 and 49/);
    assert.match(report.paused, /DRAINING/);
    assert.match(report.affected, /hold on worker for B/);
    assert.match(report.suggested, /--queue b\.txt/);
    assert.equal(report.failed[0], 1);
    assert.doesNotMatch(report.failed[1], /✓/);
    assert.doesNotMatch(report.wrong[1], /✓/);
    assert.equal(report.good[0], 0);
    assert.match(report.good[1], /✓ \d+ missing/);
    assert.equal(report.premature[0], 1);
    assert.doesNotMatch(report.premature[1], /✓/);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('keyboard only: type, complete, recall and use the Commands list', async () => {
  const app = await openPage('rota/?tour=0', { engine });
  const { page } = app;
  try {
    await page.locator('[data-shell="storage"] input').focus();
    await page.keyboard.type('rota pool-stat');
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('[data-shell="storage"] input').inputValue(), 'rota pool-status ');
    await page.keyboard.press('Enter');
    await page.locator('[data-shell="storage"] .out', { hasText: 'live_cpu_units=12' }).waitFor();
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.locator('[data-shell="storage"] input').inputValue(), 'rota pool-status ');
    await page.keyboard.press('Control+k');
    await page.locator('#palette').waitFor({ state: 'visible' });
    await page.keyboard.type('Queue A');
    await page.keyboard.press(app.buttonTab);
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement?.closest('[data-shell]')?.getAttribute('data-shell')), 'storage');
    assert.equal(await page.locator('[data-shell="storage"] input').inputValue(), SUBMIT_A);
    await page.keyboard.press('Enter');
    await page.evaluate(() => /** @type {any} */ (window).RotaDemo.advance(90));
    const state = await page.evaluate(() => /** @type {any} */ (window).RotaDemo.state());
    assert.deepEqual(state.queues[0].running, { storage: 4, worker: 8 });
    assert.match(await page.locator('#dashboard').innerText(), /A\s+\|my-analysis\|4-8/);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('the tour moves to each target, reacts, and steps by Back, Next and keyboard; reduced motion places it without flying', async () => {
  const app = await openPage('rota/?tour=1', { engine });
  const { page } = app;
  try {
    const tour = () => page.evaluate(() => { const t = /** @type {any} */ (window).RotaDemo.tour; return { index: t.index, peek: t.peek, active: t.active }; });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('.bubble').waitFor();
    assert.equal(await page.locator('[data-tour="back"]').isDisabled(), true, 'no Back on the first step');
    assert.ok(['top', 'right', 'bottom', 'left'].includes((await tour()).peek), 'Monte peeks from an edge of the panel');
    await page.locator('[data-tour="next"]').click();
    assert.equal(await page.locator('.bubble-title').textContent(), 'Inspect the pool');
    await page.locator('.bubble .suggest').click();
    await page.keyboard.press('Enter');
    await page.locator('.bubble-reaction', { hasText: 'state=ACTIVE' }).waitFor();
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0, 'no flight under reduced motion');
    await page.locator('.bubble').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('.bubble-title').textContent(), 'The dashboard');
    await page.waitForFunction(() => !document.querySelector('.tour-unit').getAnimations({ subtree: true }).length);
    assert.ok(await beside(page, '#win-monitor'), 'the panel sits beside the dashboard window');
    await page.locator('[data-tour="back"]').click();
    assert.equal(await page.locator('.bubble-title').textContent(), 'Inspect the pool');
    // The last step: Next is off; Replay and Done take over.
    await page.evaluate(() => /** @type {any} */ (window).RotaDemo.tour.go(99));
    assert.equal(await page.locator('.bubble-title').textContent(), "That's the tour");
    assert.equal(await page.locator('[data-tour="next"]').isDisabled(), true);
    assert.equal(await page.locator('[data-tour="end"]').textContent(), 'Done');
    await page.locator('[data-tour="replay"]').click();
    assert.equal(await page.locator('.bubble-title').textContent(), 'Hello');
    await page.locator('.bubble').focus();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#guide').isHidden(), true);
    await page.locator('#tour-button').click();
    assert.equal(await page.locator('.bubble-title').textContent(), 'Hello');
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('Monte and the panel glide as one unit, along one path without jumps, to the next window', async () => {
  // Tall enough that every window is in view, so no scrolling joins the glide.
  const app = await openPage('rota/?tour=1', { engine, height: 1500 });
  const { page } = app;
  try {
    const unitMoves = () => page.waitForFunction(() => document.querySelector('.tour-unit').getAnimations().length > 0);
    const settle = () => page.waitForFunction(() => !document.querySelector('.tour-unit').getAnimations({ subtree: true }).length);
    await page.locator('.bubble').waitFor();
    await page.evaluate(() => /** @type {any} */ (window).RotaDemo.tour.go(7));
    await unitMoves();
    await settle();
    assert.equal(await page.locator('.bubble-title').textContent(), 'A second queue');
    // From the pool view up to the dashboard: the panel stays on the same side.
    const glide = await sampleGlide(page, '.tour-grip', '.bubble', () => page.locator('[data-tour="next"]').click());
    assert.ok(glide.frames > 10 && glide.distance > 150, `a real move (${glide.frames} frames, ${Math.round(glide.distance)} px)`);
    assert.ok(glide.spread <= 3, `the panel keeps its place beside Monte (drifts ${glide.spread.toFixed(1)} px)`);
    assert.ok(glide.monotonic, 'one path, without doubling back');
    assert.ok(glide.largest <= 0.1 * glide.distance + 2, `no jumps (${glide.largest.toFixed(1)} px of ${Math.round(glide.distance)} in one frame)`);
    await settle();
    const grip = await page.locator('.tour-grip').boundingBox();
    assert.deepEqual([Math.round(grip.x), Math.round(grip.y)], [Math.round(glide.end.x), Math.round(glide.end.y)], 'it stops where the glide ended');
    assert.ok(await beside(page, '#win-monitor'), 'the panel sits beside the dashboard');
    // Across the page, from the dashboard to the storage window, the panel changes side smoothly as it goes.
    const across = await sampleGlide(page, '.tour-grip', '.bubble', () => page.evaluate(() => /** @type {any} */ (window).RotaDemo.tour.go(3)));
    assert.ok(across.monotonic && across.largest <= 0.1 * across.distance + 2, `one smooth path (${across.largest.toFixed(1)} of ${Math.round(across.distance)})`);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('the tour guide glides between steps, drags aside with its panel by mouse, touch and keyboard, and snaps back', async () => {
  const app = await openPage('rota/?tour=1', { engine, touch: engine === 'chromium' });
  const { page } = app;
  try {
    const bubble = page.locator('.bubble');
    const where = async () => { const r = await bubble.boundingBox(); return [Math.round(r.x), Math.round(r.y)]; };
    const settle = () => page.waitForFunction(() => !document.querySelector('.tour-unit').getAnimations({ subtree: true }).length);
    await bubble.waitFor();
    await settle();
    await page.locator('[data-tour="next"]').click();
    await settle();
    const before = await where();
    // To the dashboard: the panel glides, with Monte behind it.
    await page.locator('[data-tour="next"]').click();
    await page.waitForFunction(() => document.querySelector('.tour-unit').getAnimations().length > 0);
    await settle();
    await page.waitForFunction(() => !(/** @type {any} */ (window).GuideRig?.scheduledPlayers));
    const peekBox = () => page.evaluate(() => { const g = /** @type {any} */ (window).RotaDemo.tour.geometry().guide; return g && g.out; });
    const home = await where();
    const peekHome = await peekBox();
    assert.notDeepEqual(home, before, 'the panel moved to the next step');
    // Dragged by its header, it stays where it was put for the following steps.
    const head = await page.locator('.tour-panel-head').boundingBox();
    const dx = home[0] > 500 ? -300 : 300, dy = home[1] > 400 ? -200 : 200;   // towards the sides with room
    await page.mouse.move(head.x + 40, head.y + head.height / 2);
    await page.mouse.down();
    await page.mouse.move(head.x + 40 + dx, head.y + head.height / 2 + dy, { steps: 6 });
    await page.mouse.up();
    const dropped = await where();
    assert.ok(Math.abs(dropped[0] - home[0] - dx) <= 2 && Math.abs(dropped[1] - home[1] - dy) <= 2, `dragged to ${dropped} from ${home}`);
    // Monte goes with the panel: where he still has room, at the same place on it.
    await page.waitForFunction(() => !(/** @type {any} */ (window).GuideRig?.scheduledPlayers));
    const carried = await peekBox();
    if (carried && peekHome && Math.abs(carried.left - peekHome.left - dx) > 2) {
      const p = await bubble.boundingBox();
      assert.ok(carried.right >= p.x - 2 && carried.left <= p.x + p.width + 2 && carried.bottom >= p.y - 2 && carried.top <= p.y + p.height + 2, 'Monte peeks from the moved panel');
    } else if (carried && peekHome) assert.ok(Math.abs(carried.top - peekHome.top - dy) <= 2, 'Monte moves with the panel');
    await page.locator('[data-tour="next"]').click();
    await settle();
    assert.equal(await page.locator('.bubble-title').textContent(), 'A first project');
    assert.deepEqual(await where(), dropped, 'it stays put on the next step');
    // The grip's arrow keys move it, and leave the step alone.
    await page.locator('.tour-grip').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    assert.deepEqual(await where(), [dropped[0] + 16, dropped[1] + 16]);
    assert.equal(await page.locator('.bubble-title').textContent(), 'A first project');
    // A touch drag moves it too (Chromium's touch events; WebKit here has no touch input to drive).
    if (engine === 'chromium') {
      const grip = await page.locator('.tour-panel-head').boundingBox();
      const cdp = await page.context().newCDPSession(page);
      const at = (dx) => [{ x: grip.x + 40 + dx, y: grip.y + grip.height / 2 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
      for (const dx of [20, 60, 100]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(dx) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      assert.deepEqual(await where(), [dropped[0] + 116, dropped[1] + 16]);
    }
    // Snap back returns the whole unit to the storage window.
    assert.equal(await page.evaluate(() => /** @type {any} */ (window).RotaDemo.tour.pinned), true);
    await page.locator('.tour-snap').click();
    await settle();
    assert.equal(await page.evaluate(() => /** @type {any} */ (window).RotaDemo.tour.pinned), false);
    assert.notDeepEqual(await where(), [dropped[0] + 16, dropped[1] + 16]);
    assert.ok(await beside(page, '#win-storage'), 'the panel is back beside the storage window');
    // Ending eases the panel out before the guide hides.
    await page.locator('[data-tour="end"]').click();
    await page.locator('#guide').waitFor({ state: 'hidden' });
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('the cable: lease expiry, jobs still running on the worker, recovery records', async () => {
  const app = await openPage('rota/?tour=0', { engine });
  const { page } = app;
  try {
    await page.waitForFunction(() => /** @type {any} */ (window).RotaDemo);
    const demo = (/** @type {string} */ f, /** @type {any} */ a) => page.evaluate(([f, a]) => /** @type {any} */ (window).RotaDemo[f](...a), [f, a]);
    await demo('setClock', [false]);
    await demo('run', [SUBMIT_A]);
    await demo('advance', [90]);
    await page.locator('#cable-button').click();
    await demo('advance', [25]);
    assert.match(await page.locator('#pool-view').innerText(), /lease expired/);
    assert.match(await page.locator('#dashboard').innerText(), /worker unavailable: ssh: connect to host worker/);
    const ps = await demo('run', ['ps', 'worker']);
    assert.ok(ps.lines.filter((/** @type {string} */ l) => l.includes('simulate.py')).length === 8, 'eight jobs still running on the worker');
    await page.locator('#cable-button').click();
    await demo('advance', [400]);
    const batch = (await demo('state', [])).queues[0].batchDir;
    const status = await demo('run', [`rota queue-status --batch_dir ${batch}`]);
    assert.ok(status.lines.some((/** @type {string} */ l) => /^share_interrupted_jobs=[1-9]/.test(l)));
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('phone: windows are tabs, the dashboard keeps 120 columns, nothing overflows the page', async () => {
  const app = await openPage('rota/?tour=0', { engine, width: 390, height: 844, touch: true, scheme: 'dark' });
  const { page } = app;
  try {
    assert.equal(await page.locator('#win-monitor').isVisible(), false);
    await page.locator('#tab-monitor').click();
    assert.equal(await page.locator('#win-monitor').isVisible(), true);
    assert.equal(await page.locator('#win-storage').isVisible(), false);
    const row = await page.locator('#dashboard .tty-row').nth(12).textContent();
    assert.ok((row ?? '').length >= 120);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    await page.locator('#tab-storage').click();
    await page.locator('[data-shell="storage"] input').fill('rota help');
    await page.locator('#win-storage .run-button').click();
    await page.locator('[data-shell="storage"] .out', { hasText: 'Usage: rota <command>' }).waitFor();
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('small phone tour keeps the suggested command and the resulting pool view accessible', async () => {
  const app = await openPage('rota/?tour=1', { engine, width: 320, height: 568, touch: true });
  const { page } = app;
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => /** @type {any} */ (window).RotaDemo.tour.go(7));
    assert.equal(await page.locator('#tab-pool').getAttribute('aria-selected'), 'true');
    await page.locator('.bubble .suggest').click();
    const input = page.getByRole('textbox', { name: 'Command on storage' });
    assert.equal(await input.evaluate(el => {
      const r = el.getBoundingClientRect();
      return document.activeElement === el && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el;
    }), true);
    await input.press('Enter');
    await page.locator('.bubble-reaction', { hasText: 'freed slots' }).waitFor();
    assert.equal(await page.locator('#tab-pool').getAttribute('aria-selected'), 'true');
    await page.locator('[data-tour="next"]').click();
    const column = page.locator('#dashboard [data-column="priority"]');
    assert.equal(await column.evaluate(el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), true, 'the priority column is exposed in the dashboard');
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});
