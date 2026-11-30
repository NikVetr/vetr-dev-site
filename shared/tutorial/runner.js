// Runs an app's tutorial from its list of steps (the format is in README.md). Each step's words live in the tour panel
// (shared/tour-guide/: Back, Next, Restart, End, a step counter, drag and the keyboard), which docks in a corner of
// the screen clear of the step's target. The app's guide stands beside the target and points at it through the rig's
// coach (shared/guide-rig/guide-coach.js), which keeps clear of the page's controls, follows scrolling and resizing
// and never takes a click. Where a busy page leaves the coach no room beside the target, it hides, and the guide
// stands on the panel instead and points towards the target from there. The guide is decorative and hidden from
// assistive technology, so every instruction is in the panel. A step can wait for the visitor to do something; once
// they have, the panel says so, the guide acknowledges it and Next becomes the primary button. Nothing advances by
// itself.
import { createTourGuide } from '../tour-guide/tour-guide.js';
import { loadRig } from './rig.js';
import { stylesheets } from './styles.js';

const MARGIN = 12;
const DEMOS = ['tap', 'press', 'drag', 'scroll'];

/** @typedef {import('./tutorial.js').TutorialStep} TutorialStep */

/**
 * @param {{guide: 'pipsqueak' | 'monte' | 'carlo', name: string, steps: TutorialStep[]}} options name: the app or page
 */
export async function createTutorial({ guide: character, name, steps }) {
  await stylesheets();
  const layer = document.createElement('div');
  layer.className = 'tutorial-layer';
  layer.hidden = true;
  layer.innerHTML = '<div class="tour-unit"><div class="tutorial-perch" role="img" aria-hidden="true"></div><div class="tutorial-panel"></div></div>';
  document.body.append(layer);
  const panel = /** @type {HTMLElement} */ (layer.querySelector('.tutorial-panel'));
  const perch = /** @type {HTMLElement} */ (layer.querySelector('.tutorial-perch'));
  panel.dataset.guide = character;
  const viewport = () => ({ left: 0, top: 0, width: document.documentElement.clientWidth, height: innerHeight });
  let side = 'below';   // where the panel hangs from the perched guide: below it, or above it when docked at the top
  const tour = createTourGuide(/** @type {HTMLElement} */ (layer.querySelector('.tour-unit')), {
    character: perch, guide: character, panel, area: viewport, sides: () => [side], label: 'Tutorial', restart: 'always',
    onBack: () => go(index - 1), onNext: () => go(index + 1), onEnd: () => stop(), onReplay: () => go(0),
  });
  panel.setAttribute('aria-label', `Tutorial: ${name}`);
  tour.body.innerHTML = '<h2 class="tutorial-title"></h2><div class="tutorial-text"></div><p class="tutorial-done"></p>';
  const title = /** @type {HTMLElement} */ (panel.querySelector('.tutorial-title'));
  const text = /** @type {HTMLElement} */ (panel.querySelector('.tutorial-text'));
  const doneLine = /** @type {HTMLElement} */ (panel.querySelector('.tutorial-done'));

  let index = 0, active = false, greeted = false, cueSerial = 0;
  const done = new Set();
  /** @type {any} */
  let coach = null;
  /** @type {Element | null} */
  let returnFocus = null;
  /** @type {(() => void)[]} */
  let unwatch = [];

  // The guide beside the target, or, when the coach has no room there, on the panel: never both.
  const showPerch = () => { perch.style.visibility = coach && !coach.host.hidden ? 'hidden' : ''; };
  const coachShown = new MutationObserver(showPerch);
  /** The rig loads with the first tutorial; a failure leaves the panel working without a guide. */
  const rig = loadRig(character, 'behaviors', 'coach').catch((error) => { console.error(error); return null; });
  async function ensureCoach() {
    const globals = await rig;
    if (!globals || coach || !active) return coach;
    coach = globals.GuideCoach.create({ character, avoid: [panel, perch], size: 112, zIndex: 9000, motion: 'auto' });
    coachShown.observe(coach.host, { attributes: true, attributeFilter: ['hidden'] });
    showPerch();
    return coach;
  }

  const targetOf = (/** @type {TutorialStep} */ step) => {
    const t = typeof step.target === 'function' ? step.target() : step.target ? document.querySelector(step.target) : null;
    return t instanceof HTMLElement && t.getClientRects().length ? t : null;
  };

  /** The panel docks in a corner clear of the target, and of as few of the page's controls as it can (bottom right
   * first, then top right, bottom left, top left), with the perched guide standing on it, or under it at the top of
   * the screen. Scrolling and resizing keep its corner while that stays clear of the target. */
  let corner = -1;
  function dock(glide = true, keep = false) {
    const el = targetOf(steps[index]);
    const W = document.documentElement.clientWidth, H = innerHeight, w = panel.offsetWidth, h = panel.offsetHeight;
    const c = perch.offsetHeight + 4;
    const t = el?.getBoundingClientRect();
    /** @type {[number, number][]} */
    const spots = [[W - w - MARGIN, H - h - MARGIN], [W - w - MARGIN, MARGIN], [MARGIN, H - h - MARGIN], [MARGIN, MARGIN]];
    const box = ([x, y]) => ({ left: x, right: x + w, top: y - c, bottom: y + h + c });
    const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const clear = spots.map((s) => !t || !meets(box(s), t));
    if (!(keep && corner >= 0 && clear[corner])) {
      const controls = [...document.querySelectorAll('button, input, select, textarea, a[href], summary')]
        .filter((x) => !layer.contains(x)).map((x) => x.getBoundingClientRect()).filter((r) => r.width && r.height);
      const covered = spots.map((s) => controls.filter((r) => meets(box(s), r)).length);
      corner = [0, 1, 2, 3].sort((a, b) => Number(clear[b]) - Number(clear[a]) || covered[a] - covered[b] || a - b)[0];
    }
    const [x, y] = spots[corner];
    side = y + h / 2 > H / 2 ? 'below' : 'above';
    const target = t ? new DOMRect(t.left, t.top, t.width, t.height) : null;
    tour.moveTo(x + w / 2 - perch.offsetWidth / 2, side === 'below' ? y - c : y + h + 4, { avoid: target, glide });
  }
  let docking = 0;
  const redock = () => { if (active && !docking) docking = requestAnimationFrame(() => { docking = 0; dock(false, true); }); };
  // The panel grows when a step is done; it stays whole on screen.
  const resized = new ResizeObserver(redock);

  /** The guide's part in a step: hello on the first, then point at the target, after a demonstration if asked. The
   * perched guide follows the same cue in its own way: waving, pointing towards the target, or acknowledging. */
  async function cue(step, el) {
    const serial = ++cueSerial;
    tour.pose(!greeted ? 'wave' : el ? 'point' : 'idle');
    const c = await ensureCoach();
    if (!c || serial !== cueSerial) return;
    if (!greeted) {
      greeted = true;
      await c.show(el ? { target: el } : {});
      await c.play('greet');
      if (serial !== cueSerial) return;
      tour.pose(el ? 'point' : 'idle');
    }
    if (!el) { await c.show(); c.wait(); return; }
    if (step.action && DEMOS.includes(step.action)) {
      await c.show({ target: el });
      await c.play(step.action);
      if (serial !== cueSerial) return;
    }
    if (step.action === 'present') c.show({ target: el }).then(() => c.play(c.placement?.side?.includes('left') ? 'present-right' : 'present-left'));
    else c.pointTo(el);
  }

  function markDone() {
    if (!active || done.has(index)) return;
    done.add(index);
    render();
    cueSerial++;
    tour.pose('happy');
    coach?.play('acknowledge');
  }

  /** Listens for what the step asks the visitor to do: see `done` in README.md. */
  function watch(step, el) {
    for (const off of unwatch) off();
    unwatch = [];
    const want = step.done;
    if (!want || done.has(index)) return;
    // After the app has handled the event and drawn its result.
    const check = () => requestAnimationFrame(() => { if (!want.when || want.when()) markDone(); });
    const within = (/** @type {Event} */ e) => (want.at ? [...document.querySelectorAll(want.at)] : el ? [el] : [])
      .some((x) => x.contains(/** @type {Node} */ (e.target)));
    const events = want.on ? [want.on] : want.when && !want.watch ? ['input', 'change', 'click'] : [];
    // With both `on` and `watch`, the visitor's action comes first, then the result it waits for.
    let acted = !want.on;
    for (const type of events) {
      const fn = (/** @type {Event} */ e) => { if (!want.on || within(e)) { acted = true; check(); } };
      document.addEventListener(type, fn, true);
      unwatch.push(() => document.removeEventListener(type, fn, true));
    }
    if (want.watch) {
      const node = document.querySelector(want.watch);
      if (!node) throw new Error(`Tutorial step ${index + 1}: nothing matches watch "${want.watch}"`);
      const observer = new MutationObserver(() => { if (acted && want.when()) markDone(); });
      observer.observe(node, { attributes: true, childList: true, subtree: true, characterData: true });
      unwatch.push(() => observer.disconnect());
    }
    if (want.when && !want.on && want.when()) markDone();
  }

  function render() {
    const step = steps[index];
    tour.update({ index, total: steps.length, ready: !step.done || done.has(index) });
    title.textContent = step.title ?? '';
    title.hidden = !step.title;
    text.innerHTML = step.text;
    doneLine.innerHTML = done.has(index) ? `<span aria-hidden="true">✓ </span>${step.reaction ?? 'Done.'}` : '';
  }

  function go(/** @type {number} */ i) {
    if (!active) return;
    index = Math.max(0, Math.min(steps.length - 1, i));
    const step = steps[index];
    const el = targetOf(step);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) el.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
    render();
    cue(step, el);
    watch(step, el);
    requestAnimationFrame(() => dock());
  }

  function start(at = 0) {
    if (!active) returnFocus = document.activeElement;
    active = true;
    done.clear();
    greeted = false;
    layer.hidden = false;
    tour.show();
    addEventListener('resize', redock);
    addEventListener('scroll', redock, true);
    resized.observe(panel);
    go(at);
    panel.focus({ preventScroll: true });
  }

  async function stop() {
    if (!active) return;
    active = false;
    cueSerial++;
    for (const off of unwatch) off();
    unwatch = [];
    removeEventListener('resize', redock);
    removeEventListener('scroll', redock, true);
    resized.disconnect();
    coachShown.disconnect();
    const c = coach;
    coach = null;
    await Promise.all([tour.hide(), c?.dismiss().then(() => c.destroy())]);
    if (!active) layer.hidden = true;
    if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
  }

  panel.addEventListener('keydown', (e) => {
    if (/** @type {HTMLElement} */ (e.target).closest('input, textarea, select')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
    else if (e.key === 'Escape') { e.preventDefault(); stop(); }
  });

  return {
    start, stop, go,
    /** guide: where the guide is, 'target' (beside it, through the coach), 'panel' (perched) or null (none yet). */
    state: () => ({ active, step: index, total: steps.length, done: done.has(index), pinned: tour.pinned,
      guide: !active ? null : coach && !coach.host.hidden ? 'target' : coach ? 'panel' : null, pose: tour.currentPose }),
  };
}
