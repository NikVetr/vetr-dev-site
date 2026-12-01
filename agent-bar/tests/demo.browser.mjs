// Drives the demo page in a real browser: the desktop opens calm (one VS Code window and one terminal, the rest in the
// dock, nothing new for the first seconds), the review shortcut brings its chat's window forward maximized with that
// chat showing, the same chat's dropdown row sends it back, each top-bar part opens its tab, History's search, Show
// context and arrows work, a Codex chat's `agent-bar send` reaches the QC chat at its next turn, and the tour starts,
// follows the visitor and ends; Monte and its panel step with Back and Next, glide as one unit, drag aside (mouse,
// touch, keyboard) and snap back, and under reduced motion nothing moves. Run with the site served on a port:
//   PLAYWRIGHT=<path to playwright> node agent-bar/tests/demo.browser.mjs [http://127.0.0.1:8717] [chromium|webkit]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { sampleGlide } from '../../shared/tour-guide/glide-check.mjs';

const require = createRequire(import.meta.url);
const playwright = require(process.env.PLAYWRIGHT || 'playwright');
const base = process.argv[2] || 'http://127.0.0.1:8717';
const engine = process.argv[3] || 'chromium';
const browser = await playwright[engine].launch();
const errors = [];

async function open(viewport, options = {}) {
  const context = await browser.newContext({ viewport, ...options });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/agent-bar/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.AgentBarDemo);
  await page.evaluate(() => window.AgentBarDemo.pause());
  return page;
}
const state = (page) => page.evaluate(() => window.AgentBarDemo.state());
const win = (s, id) => s.windows.find((w) => w.id === id);

try {
  const page = await open({ width: 1440, height: 900 });
  let s = await state(page);
  // A calm opening: the focused VS Code window and one terminal, side by side; the other windows wait in the dock.
  assert.deepEqual(s.windows.filter((w) => !w.minimized).map((w) => w.id).sort(), ['terminal:4410', 'w-figures']);
  assert.equal(s.focus, 'w-figures');
  const [a, b] = await Promise.all(['w-figures', 'terminal:4410'].map((id) => page.locator(`section[data-win="${id}"]`).boundingBox()));
  assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x, 'the two open windows do not overlap');
  assert.equal(await page.locator('.dock-item[data-kind="terminal"] .dots i').count(), 3, 'the dock still counts every terminal');
  const box = selector => page.locator(selector).boundingBox();
  const [caret, projects, clock, system] = await Promise.all(['.tracker-nav-arrow', '.tracker-quick [data-group="0"]', '.panel-clock', '.panel-system'].map(box));
  assert.ok(projects.x >= caret.x + caret.width - 1 && projects.x - caret.x - caret.width < 10);
  assert.ok(Math.abs(system.x - clock.x - clock.width) < 2 && Math.abs(1440 - system.x - system.width) < 8);
  const quiet = await page.evaluate(() => window.AgentBarDemo.tick(10));
  assert.equal(quiet.notifications.length, 0, 'nothing new in the first ten seconds');
  assert.deepEqual(quiet.shortcuts.map((g) => g.project), s.shortcuts.map((g) => g.project));
  assert.deepEqual(s.providers.claude, { open: 5, review: 3 });
  assert.deepEqual(s.shortcuts.map((g) => g.project), ['paper-figures', 'sampler-study', 'rnaseq-pipeline']);
  assert.equal(await page.locator('.tracker-quick-group .tracker-quick-bubble').count(), 2, 'paper-figures has two numbered bubbles');

  // Grab the background terminal and drag it over VS Code. Check the actual hit target before releasing the mouse.
  const terminal = 'terminal:4410';
  const title = await page.locator(`section[data-win="${terminal}"] .titlebar`).boundingBox();
  const overlap = { x: a.x + a.width / 2, y: a.y + 45 };
  await page.mouse.move(title.x + title.width / 2, title.y + title.height / 2);
  await page.mouse.down();
  assert.equal((await state(page)).focus, terminal, 'grabbing the title focuses the terminal');
  await page.mouse.move(overlap.x, overlap.y, { steps: 8 });
  const terminalOnTop = ({ x, y }) => document.elementFromPoint(x, y)?.closest('section[data-win]')?.getAttribute('data-win') === 'terminal:4410';
  await page.waitForFunction(terminalOnTop, overlap);
  await page.mouse.up();
  assert.ok(await page.evaluate(terminalOnTop, overlap), 'the dropped terminal stays in front');

  // A review shortcut: that chat's window comes forward, maximized, showing that chat, and its review clears.
  const tune = s.chats.find((c) => c.title === 'Tune the step-size adaptation');
  await page.locator(`.tracker-quick [data-key="${tune.key}"]`).click();
  s = await state(page);
  assert.equal(s.focus, 'w-sampler');
  assert.equal(win(s, 'w-sampler').maximized, true);
  assert.equal(win(s, 'w-sampler').shown, tune.key);
  assert.deepEqual(s.chats.find((c) => c.key === tune.key).unread, []);
  assert.equal(await page.locator('[data-win="w-sampler"] .code-tab.active').innerText().then((t) => t.includes('Tune the step-size')), true);

  // The same chat again in the dropdown sends the window back where it was.
  await page.locator('[data-part="conversations"]').first().click();
  const row = page.locator(`.tracker-conversation[data-key="${tune.key}"]`);
  assert.match(await row.innerText(), /click to return/);
  await row.click();
  s = await state(page);
  assert.equal(win(s, 'w-sampler').maximized, false);
  assert.equal(win(s, 'w-sampler').minimized, true, 'back to the dock, where it was');
  assert.equal(s.dropdown, null);

  // A bubble opens one chat of a project with several.
  await page.locator('.tracker-quick-group .tracker-quick-bubble').nth(1).click();
  s = await state(page);
  assert.equal(s.focus, 'w-figures');
  assert.equal(s.chats.find((c) => c.key === win(s, 'w-figures').shown).title, 'Check the reference formatting');

  // Each top-bar part opens its own tab; the same part again closes the dropdown.
  for (const [part, view] of [['quota', 'quota'], ['queues', 'queues'], ['messages', 'messages'], ['tickets', 'tickets'], ['conversations', 'conversations']]) {
    await page.locator(`[data-part="${part}"]`).first().click();
    assert.equal((await state(page)).dropdown?.view, view, `${part} opens ${view}`);
  }
  await page.locator('[data-part="conversations"]').first().click();
  assert.equal((await state(page)).dropdown, null);

  // All nine tabs render, by mouse and by arrow keys.
  await page.locator('[data-part="conversations"]').first().click();
  for (const name of ['Queues', 'Cluster', 'Git', 'Messages', 'Tickets', 'History', 'Quota', 'Info', 'Chats']) {
    await page.getByRole('tab', { name, exact: true }).click();
    assert.ok(await page.locator('#tracker-panel').innerText().then((t) => t.trim().length > 20), `${name} has rows`);
  }
  await page.getByRole('tab', { name: 'Chats', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  assert.equal((await state(page)).dropdown.view, 'queues');
  await page.keyboard.press('Escape');
  assert.equal((await state(page)).dropdown, null);

  // History: search, Show context, then the arrows.
  await page.locator('[data-part="conversations"]').first().click();
  await page.getByRole('tab', { name: 'History', exact: true }).click();
  await page.locator('.tracker-search').fill('warmup step');
  const context = page.locator('[data-act="context"]').first();
  await context.click();
  const nav = page.locator('.tracker-history-nav');
  assert.match(await nav.innerText(), /Message 1 of \d+ · Hit 1 of \d+/);
  await page.locator('[data-act="hit"][data-step="1"]').click();
  assert.match(await nav.innerText(), /Hit 2 of|Message 2 of/);
  await page.keyboard.press('Escape');

  // Messages: approving the Codex chat runs `agent-bar send`; the QC chat reads it at its next turn.
  s = await state(page);
  const retry = s.chats.find((c) => c.title === 'Add retries to the alignment step');
  const qc = s.chats.find((c) => c.title === 'Summarize the QC failures');
  const before = qc.letters;
  await page.locator(`.tracker-quick [data-key="${retry.key}"]`).click();
  await page.locator(`[data-win="${retry.window}"] .suggest[data-text="Allow"]`).click();
  await page.evaluate(() => window.AgentBarDemo.tick(12));
  s = await state(page);
  assert.equal(s.chats.find((c) => c.key === qc.key).letters, before + 1, 'the note arrived unread');
  assert.match(await page.locator(`[data-win="${retry.window}"] .chat-log`).innerText(), /agent-bar send/);
  // The QC chat's row in the dropdown brings its terminal forward (Chats keeps History's search, so clear it).
  await page.locator('[data-part="conversations"]').first().click();
  await page.locator('.tracker-search').fill('');
  await page.locator(`.tracker-conversation[data-key="${qc.key}"]`).click();
  await page.locator(`[data-win="${qc.window}"] .suggest`).first().click();
  await page.evaluate(() => window.AgentBarDemo.tick(4));
  assert.match(await page.locator(`[data-win="${qc.window}"] .chat-log`).innerText(), /\[agent-bar\] 2 unread messages/);
  await page.evaluate(() => window.AgentBarDemo.tick(6));
  assert.equal((await state(page)).chats.find((c) => c.key === qc.key).letters, 0, 'the chat read its mail');

  // A prompt and a History search written as markup show as typed and add no elements.
  const hostile = `<img src=x onerror="window.__xss = 1">`;
  assert.equal((await page.evaluate(([key, text]) => window.AgentBarDemo.prompt(key, text), [qc.key, hostile])).ok, true);
  assert.ok((await page.locator(`[data-win="${qc.window}"] .chat-log`).innerText()).includes(hostile));
  await page.locator('[data-part="conversations"]').first().click();
  await page.getByRole('tab', { name: 'History', exact: true }).click();
  await page.locator('.tracker-search').fill(hostile);
  assert.equal(await page.locator('img[src="x"]').count(), 0);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  await page.locator('.tracker-search').fill('');
  await page.keyboard.press('Escape');

  // The tour: starts, cheers when the visitor does the step, and ends with Escape.
  await page.keyboard.press('t');
  await page.waitForTimeout(100);
  assert.equal((await state(page)).tour.step, 0);
  await page.locator('[data-part="conversations"]').first().click();
  assert.equal((await state(page)).tour.tried, true);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  assert.equal((await state(page)).tour.active, false);
  await page.close();

  // The tour panel: Back and Next, a glide between steps, dragging by mouse and keyboard, Snap back, and the last step.
  const tourPage = await open({ width: 1440, height: 900 });
  const tour = () => tourPage.evaluate(() => window.AgentBarDemo.tour.state());
  const bubble = tourPage.locator('.tour-bubble');
  const where = async () => { const r = await bubble.boundingBox(); return [Math.round(r.x), Math.round(r.y)]; };
  const settle = () => tourPage.waitForFunction(() => !document.querySelector('.tour-unit').getAnimations({ subtree: true }).length);
  await tourPage.evaluate(() => window.AgentBarDemo.tour.start());
  await bubble.waitFor();
  await settle();
  // Monte peeks from behind the panel, from one of its edges (shared/tests/guide-placement.browser.mjs checks which,
  // and that he covers nothing he should not).
  const peekBox = () => tourPage.evaluate(() => { const g = window.AgentBarDemo.tour.geometry().guide; return g && g.out; });
  await tourPage.waitForFunction(() => window.AgentBarDemo.tour.state().peek !== null && !window.GuideRig?.scheduledPlayers);
  assert.ok(['top', 'right', 'bottom', 'left'].includes((await tour()).peek), 'Monte peeks from an edge of the panel');
  assert.equal(await tourPage.locator('.tour-peek:not([hidden])').getAttribute('aria-hidden'), 'true', 'Monte is hidden from assistive technology');
  assert.equal(await tourPage.locator('[data-tour="back"]').isDisabled(), true, 'no Back on the first step');
  assert.ok(await tourPage.locator('[data-tour="next"]').isDisabled());
  await tourPage.keyboard.press('ArrowRight');
  assert.equal((await tour()).step, 0);
  await tourPage.locator('.tracker-bar-chats').click();
  await tourPage.locator('.tracker-bar-chats').click();
  await tourPage.waitForTimeout(2800);
  assert.equal((await tour()).step, 0, 'completing the task waits for Next');
  await settle();
  const first = await where();
  // Next: the panel, with Monte behind it, glides along one path without jumps to the review button.
  const glide = await sampleGlide(tourPage, '.tour-grip', '.tour-bubble', () => tourPage.locator('[data-tour="next"]').click());
  assert.ok(glide.frames > 10 && glide.distance > 200, `a real move (${glide.frames} frames, ${Math.round(glide.distance)} px)`);
  assert.ok(glide.spread <= 3, `the panel keeps its place beside Monte (drifts ${glide.spread.toFixed(1)} px)`);
  assert.ok(glide.monotonic, 'one path, without doubling back');
  assert.ok(glide.largest <= 0.1 * glide.distance + 2, `no jumps (${glide.largest.toFixed(1)} px of ${Math.round(glide.distance)} in one frame)`);
  await settle();
  // Beside the target: the panel within reach of it but not over it (Monte stands on the panel's edge, or stays out of
  // sight where it would cover text or a control; shared/tests/guide-placement.browser.mjs checks that).
  const button = () => tourPage.locator('.tracker-quick [data-act="shortcut"][data-key^="claude:5b1c"]').boundingBox();
  const beside = async () => {
    const p = await bubble.boundingBox(), t = await button();
    const overlaps = (d) => p.x < t.x + t.width + d && t.x < p.x + p.width + d && p.y < t.y + t.height + d && t.y < p.y + p.height + d;
    return overlaps(80) && !overlaps(0);
  };
  const gripAt = await tourPage.locator('.tour-grip').boundingBox();
  assert.deepEqual([Math.round(gripAt.x), Math.round(gripAt.y)], [Math.round(glide.end.x), Math.round(glide.end.y)], 'it stops where the glide ended');
  assert.ok(await beside(), 'beside the review button');
  assert.equal((await tour()).step, 1);
  assert.notDeepEqual(await where(), first, 'the panel moved to the next step');
  const glideEnd = await where();
  await tourPage.locator('[data-tour="back"]').click();
  assert.equal((await tour()).step, 0);
  await tourPage.waitForFunction(() => document.querySelector('.tour-unit').getAnimations().length > 0);
  await settle();
  const startDrag = await where();
  const peek0 = await peekBox();
  const target = await tourPage.locator('.tracker-bar-chats').boundingBox();
  assert.ok(startDrag[0] < target.x + target.width + 80 && startDrag[1] <= target.y + target.height + 80, 'Back returns to the chat counts');
  // Dragged by its header, it stays where it was put for the following steps.
  const head = await tourPage.locator('.tour-panel-head').boundingBox();
  await tourPage.mouse.move(head.x + head.width / 2, head.y + head.height / 2);
  await tourPage.mouse.down();
  await tourPage.mouse.move(head.x + head.width / 2 + 400, head.y + head.height / 2 + 250, { steps: 6 });
  await tourPage.mouse.up();
  const dropped = await where();
  assert.ok(Math.abs(dropped[0] - startDrag[0] - 400) <= 2 && Math.abs(dropped[1] - startDrag[1] - 250) <= 2, `dragged to ${dropped} from ${startDrag}`);
  // Monte goes with the panel: where he still has room, at the same place on it.
  await tourPage.waitForFunction(() => !window.GuideRig?.scheduledPlayers);
  const carried = await peekBox();
  if (carried && peek0 && Math.abs(carried.left - peek0.left - 400) > 2) {
    const p = await bubble.boundingBox();
    assert.ok(carried.right >= p.x - 2 && carried.left <= p.x + p.width + 2 && carried.bottom >= p.y - 2 && carried.top <= p.y + p.height + 2, 'Monte peeks from the moved panel');
  } else if (carried && peek0) assert.ok(Math.abs(carried.top - peek0.top - 250) <= 2, 'Monte moves with the panel');
  assert.equal((await tour()).pinned, true);
  await tourPage.locator('[data-tour="next"]').click();
  await settle();
  assert.equal((await tour()).step, 1);
  assert.deepEqual(await where(), dropped, 'it stays put on the next step');
  // The grip's arrow keys move it, and leave the step alone.
  await tourPage.locator('.tour-grip').focus();
  await tourPage.keyboard.press('ArrowLeft');
  await tourPage.keyboard.press('Shift+ArrowUp');
  assert.deepEqual(await where(), [dropped[0] - 16, dropped[1] - 64]);
  assert.equal((await tour()).step, 1);
  // Snap back returns the whole unit to the review button, the panel where it was beside Monte.
  await tourPage.locator('.tour-snap').click();
  await settle();
  assert.equal((await tour()).pinned, false);
  assert.equal(await tourPage.locator('.tour-snap').isHidden(), true);
  assert.deepEqual(await where(), glideEnd, 'the panel is back in its place');
  assert.ok(await beside(), 'Monte and the panel are back at the review button');
  // The last step: Next is off; Replay and Done take over.
  await tourPage.evaluate(() => window.AgentBarDemo.tour.go(11));
  await tourPage.waitForFunction(() => window.AgentBarDemo.tour.state().step === 11);
  await settle();
  assert.equal(await tourPage.locator('[data-tour="next"]').isDisabled(), true);
  assert.equal(await tourPage.locator('[data-tour="end"]').innerText(), 'Done');
  await tourPage.locator('[data-tour="replay"]').click();
  assert.equal((await tour()).step, 0);
  await tourPage.locator('[data-tour="end"]').click();
  await bubble.waitFor({ state: 'hidden' });
  assert.equal((await tour()).active, false);
  // Under reduced motion the panel and Monte are placed at once.
  await tourPage.emulateMedia({ reducedMotion: 'reduce' });
  await tourPage.keyboard.press('t');
  await bubble.waitFor();
  await tourPage.locator('.tracker-bar-chats').click();
  await tourPage.locator('[data-tour="next"]').press('ArrowRight');
  assert.equal((await tour()).step, 1);
  // Once the panel is at the review button, nothing is still on its way there: the unit jumped.
  await tourPage.waitForFunction(() => {
    const d = document.querySelector('.tour-bubble').getBoundingClientRect(), t = document.querySelector('.tracker-quick [data-act="shortcut"][data-key^="claude:5b1c"]').getBoundingClientRect();
    return d.left < t.right + 80 && t.left < d.right + 80 && d.top < t.bottom + 80 && t.top < d.bottom + 80;
  });
  assert.equal(await tourPage.evaluate(() => document.getAnimations().length), 0, 'nothing animates under reduced motion');
  await tourPage.keyboard.press('Escape');
  assert.equal(await bubble.isHidden(), true, 'ends at once under reduced motion');
  await tourPage.close();

  // A phone: the stacked view keeps the bar, the front window and the dropdown usable by touch.
  // Finished queues: the release chat, there only because sampler-study's queues finished, gets an outlined bubble and
  // the group its queue count; a middle click clears that bubble and a right click on the project name clears the
  // whole project, neither opening a window.
  const queues = await open({ width: 1440, height: 900 });
  let q = await queues.evaluate(() => window.AgentBarDemo.tick(80));
  const releaseKey = q.chats.find((c) => c.title === 'Prepare the 0.4 release').key;
  const outlined = queues.locator(`.tracker-quick-bubble-queues[data-key="${releaseKey}"]`);
  await outlined.waitFor();
  assert.equal(await outlined.evaluate((el) => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)', 'outlined, not filled');
  const name = queues.locator('.tracker-quick-group-name', { hasText: 'sampler-study' });
  assert.match(await name.innerText(), /sampler-study Q 2\/2/);
  const focus = q.focus;
  await outlined.click({ button: 'middle' });
  q = await state(queues);
  assert.deepEqual(q.chats.find((c) => c.key === releaseKey).unread, [], 'a middle click clears the chat');
  assert.equal(q.focus, focus, 'and opens nothing');
  await name.click({ button: 'right' });
  q = await state(queues);
  assert.ok(!q.shortcuts.some((g) => g.project === 'sampler-study'), 'a right click on the project clears all its chats');
  assert.equal(q.focus, focus);
  await queues.close();

  const replay = await open({ width: 1280, height: 760 });
  await replay.evaluate(() => localStorage.setItem('vetr:tutorials', 'on'));
  await replay.reload();
  const monte = replay.getByRole('button', { name: 'Ask Monte about the tutorial' });
  const yes = replay.getByRole('button', { name: 'Yes', exact: true });
  const no = replay.getByRole('button', { name: 'No', exact: true });
  const waitingHead = replay.locator('.tutorial-offer-head');
  await yes.waitFor();
  const invitation = await waitingHead.boundingBox();
  await no.click(); // The first visit still offers the tutorial once.
  await monte.waitFor();
  assert.equal(await yes.isVisible(), false, 'declining leaves just Monte');
  await replay.reload();
  await monte.waitFor();
  assert.equal(await yes.isVisible(), false, 'return visits start with just Monte');
  const hit = await monte.boundingBox();
  assert.ok(hit.x + hit.width >= 1279 && hit.y + hit.height >= 700 && hit.y + hit.height < 730, 'Monte peeks at the lower-right edge');
  assert.equal((await waitingHead.boundingBox()).y, invitation.y, 'both invitations emerge at the same height');
  await monte.press('Enter');
  assert.ok(await yes.evaluate(el => el === document.activeElement));
  await no.click();
  assert.ok(await monte.evaluate(el => el === document.activeElement));
  assert.equal(await yes.isVisible(), false);
  await monte.click();
  await replay.keyboard.press('Escape');
  assert.equal(await yes.isVisible(), false);
  await monte.click();
  const standingFloor = await waitingHead.locator('canvas').evaluate(canvas => {
    const scene = window.GuideBarrier.createDefinition('monte', 'left');
    const idle = scene.inspect(scene.states.idle).actor;
    const rect = canvas.getBoundingClientRect();
    return rect.top + (idle.y + (228 - 130) * idle.scale) * rect.height / 240;
  });
  await yes.click();
  await replay.locator('.tutorial-entrance[data-action="pull"]').waitFor();
  const drawn = await replay.locator('.tour-bubble').boundingBox();
  assert.ok(Math.abs(drawn.y + drawn.height - standingFloor) < 2, 'Monte and the panel share his original standing floor');
  await replay.locator('.tutorial-entrance[data-action="return"]').waitFor();
  await replay.locator('.tutorial-entrance').waitFor({ state: 'detached' });
  assert.equal((await state(replay)).tour.step, 0);
  assert.equal(await replay.locator('.tutorial-offer').count(), 0);
  await replay.getByRole('button', { name: 'End tour', exact: true }).click();
  await replay.locator('.tour-departure[data-action="drag-down"]').waitFor();
  assert.equal(await replay.locator('.tutorial-offer').count(), 0, 'Monte finishes taking the panel away first');
  await monte.waitFor();
  assert.equal(await replay.locator('#tour').isVisible(), false);
  assert.equal(await yes.isVisible(), false);
  await replay.keyboard.press('t');
  await replay.locator('.tutorial-entrance[data-action="return"]').waitFor();
  await replay.locator('.tutorial-entrance').waitFor({ state: 'detached' });
  await replay.keyboard.press('Escape');
  await replay.locator('.tour-departure').waitFor();
  await replay.keyboard.press('t');
  await replay.locator('.tutorial-entrance[data-action="pull"]').waitFor();
  assert.equal(await monte.count(), 0, 'an interrupted exit does not leave a second Monte');
  assert.equal((await state(replay)).tour.step, 0);
  await replay.close();

  const phone = await open({ width: 390, height: 844 }, { hasTouch: true, isMobile: engine === 'chromium' });
  assert.equal((await state(phone)).phone, true);
  const width = await phone.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(width <= 390, `no horizontal page scroll (${width})`);
  await phone.locator(`.tracker-quick [data-key="${tune.key}"]`).tap();
  assert.equal((await state(phone)).focus, 'w-sampler');
  await phone.locator('section[data-win="w-sampler"]').waitFor({ state: 'visible', timeout: 3000 });
  await phone.locator('[data-part="queues"]').tap();
  assert.equal((await state(phone)).dropdown.view, 'queues');
  // The tour panel fits the phone and drags by touch.
  await phone.evaluate(() => { window.AgentBarDemo.open(null); window.AgentBarDemo.tour.start(); });
  const panel = phone.locator('.tour-bubble');
  await panel.waitFor();
  await phone.waitForFunction(() => !document.querySelector('.tour-unit').getAnimations({ subtree: true }).length);
  const panelAt = await panel.boundingBox();
  assert.ok(panelAt.x >= 0 && panelAt.x + panelAt.width <= 390, 'the panel fits the phone');
  if (engine === 'chromium') {
    const grip = await phone.locator('.tour-panel-head').boundingBox();
    const cdp = await phone.context().newCDPSession(phone);
    const at = (dy) => [{ x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 + dy }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    // A deliberate drag and release. Chromium treats back-to-back moves as a fling and consumes the next tap.
    for (const dy of [20, 60, 120]) {
      await phone.waitForTimeout(60);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(dy) });
    }
    await phone.waitForTimeout(180);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const after = await panel.boundingBox();
    assert.ok(Math.abs(after.y - panelAt.y - 120) <= 2, `a touch drag moved the panel (${panelAt.y} → ${after.y})`);
    assert.equal((await state(phone)).tour.pinned, true);
  }
  // With motion disabled, end the tour and invite Monte back by touch.
  await phone.emulateMedia({ reducedMotion: 'reduce' });
  await panel.getByRole('button', { name: 'End tour', exact: true }).tap();
  const phoneMonte = phone.getByRole('button', { name: 'Ask Monte about the tutorial' });
  await phoneMonte.tap();
  await phone.getByRole('button', { name: 'Yes', exact: true }).tap();
  assert.equal((await state(phone)).tour.step, 0);
  await panel.getByRole('button', { name: 'End tour', exact: true }).tap();
  await phoneMonte.waitFor();
  const tutorials = phone.getByRole('switch', { name: 'Tutorials', exact: true });
  await tutorials.tap();
  assert.equal(await phoneMonte.count(), 0);
  await tutorials.tap();
  await phoneMonte.waitFor();
  assert.equal(await phone.getByRole('button', { name: 'Yes', exact: true }).isVisible(), false);
  const choices = new Map();
  for (const name of ['Tutorials', 'Animations', 'Dark mode']) {
    const control = phone.getByRole('switch', { name, exact: true });
    await control.waitFor();
    const expected = String((await control.getAttribute('aria-checked')) !== 'true');
    await control.tap();
    assert.equal(await control.getAttribute('aria-checked'), expected, name);
    choices.set(name, expected);
  }
  // Keep the directory check local, as in the shared browser harness.
  await phone.route(/googletagmanager|google-analytics/, route => route.abort());
  await phone.goto(base);
  for (const [name, expected] of choices) {
    const control = phone.getByRole('switch', { name, exact: true });
    await control.waitFor();
    assert.equal(await control.getAttribute('aria-checked'), expected, name + ' is shared with the directory');
  }
  await phone.close();
  assert.deepEqual(errors, []);
  console.log(`agent-bar demo: ${engine} ok`);
} finally {
  await browser.close();
}
