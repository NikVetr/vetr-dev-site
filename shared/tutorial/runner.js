// Runs an app's tutorial from its list of steps (the format is in README.md). Each step's words live in the tour panel
// (shared/tour-guide/: Back, Next, Restart, End, a step counter, drag and the keyboard), which docks in a corner of
// the screen clear of the step's target and of anything else the step asks the reader to look at (`reveal`),
// scrolling them into view first. The app's guide never covers visible text, a control or the target
// (./placement.js): it stands beside the target where there is an empty margin, gutter or blank stretch of a card,
// or else on the panel's edge, and points at the target; with no room for either it stays out of sight. The guide is
// decorative and hidden from assistive technology, so every instruction is in the panel. A step can wait for the
// visitor to do something; once they have, the panel says so, the guide acknowledges it and Next becomes the primary
// button. Nothing advances by itself.
import { createTourGuide } from '../tour-guide/tour-guide.js';
import { mountGuide } from './rig.js';
import { box, directionTo, grow, meets, obstacles, panelContents, spotBeside, spotOnPanel, union } from './placement.js';
import { stylesheets } from './styles.js';

const MARGIN = 12;
const DEMOS = ['tap', 'press', 'drag', 'scroll'];

/** @typedef {import('./tutorial.js').TutorialStep} TutorialStep */
/** @typedef {import('./placement.js').Box} Box */

/**
 * @param {{guide: 'pipsqueak' | 'monte' | 'carlo', name: string, steps: TutorialStep[]}} options name: the app or page
 */
export async function createTutorial({ guide: character, name, steps }) {
  await stylesheets();
  const layer = document.createElement('div');
  layer.className = 'tutorial-layer';
  layer.hidden = true;
  layer.innerHTML = '<div class="tutorial-stand" aria-hidden="true" hidden></div><div class="tour-unit"><div class="tutorial-perch" aria-hidden="true"></div><div class="tutorial-panel"></div></div>';
  document.body.append(layer);
  const panel = /** @type {HTMLElement} */ (layer.querySelector('.tutorial-panel'));
  const perch = /** @type {HTMLElement} */ (layer.querySelector('.tutorial-perch'));
  const stand = /** @type {HTMLElement} */ (layer.querySelector('.tutorial-stand'));
  panel.dataset.guide = character;
  const viewport = () => ({ left: 0, top: 0, width: document.documentElement.clientWidth, height: innerHeight });
  const tour = createTourGuide(/** @type {HTMLElement} */ (layer.querySelector('.tour-unit')), {
    character: perch, guide: character, panel, area: viewport, label: 'Tutorial', restart: 'always',
    onBack: () => go(index - 1), onNext: () => go(index + 1), onEnd: () => stop(), onReplay: () => go(0),
  });
  panel.setAttribute('aria-label', `Tutorial: ${name}`);
  tour.body.innerHTML = '<h2 class="tutorial-title"></h2><div class="tutorial-text"></div><p class="tutorial-done"></p>';
  const title = /** @type {HTMLElement} */ (panel.querySelector('.tutorial-title'));
  const text = /** @type {HTMLElement} */ (panel.querySelector('.tutorial-text'));
  const doneLine = /** @type {HTMLElement} */ (panel.querySelector('.tutorial-done'));

  let index = 0, active = false, greeted = false, cueSerial = 0;
  const done = new Set();
  /** @type {Element | null} */
  let returnFocus = null;
  /** @type {(() => void)[]} */
  let unwatch = [];
  /** Where the guide is: 'target' (beside it), 'panel' (on its edge) or null (out of sight). */
  let where = /** @type {'target' | 'panel' | null} */ (null);
  let standBox = /** @type {Box | null} */ (null);
  let perchAt = /** @type {{x: number, y: number} | null} */ (null);
  let standing = /** @type {ReturnType<typeof mountGuide> | null} */ (null);

  const targetOf = (/** @type {TutorialStep} */ step) => {
    const t = typeof step.target === 'function' ? step.target() : step.target ? document.querySelector(step.target) : null;
    return t instanceof HTMLElement && t.getClientRects().length ? t : null;
  };
  /** The target and the step's reveal regions, as they are on screen now. */
  function keepOf(/** @type {TutorialStep} */ step) {
    const el = targetOf(step);
    const reveal = (step.reveal ?? []).flatMap((s) => [...document.querySelectorAll(s)]).map((x) => x.getBoundingClientRect()).filter((r) => r.width && r.height);
    return { el, target: el?.getBoundingClientRect() ?? null, reveal };
  }

  /** Scrolls the target and its reveal regions into view, leaving room for the panel in a corner clear of them: no
   * scroll if that works already, else centred, else with them above the panel (and its guide), else below it. */
  function reveal(/** @type {TutorialStep} */ step) {
    const { target, reveal: extra } = keepOf(step);
    if (!target && !extra.length) return;
    const keep = union([...(target ? [target] : []), ...extra]);
    const W = document.documentElement.clientWidth, H = innerHeight, w = panel.offsetWidth, h = panel.offsetHeight;
    const lo = -scrollY, hi = Math.max(0, document.documentElement.scrollHeight - H - scrollY);   // how far the page can scroll
    const room = perch.offsetHeight - 22;   // the guide on the panel's edge
    const corners = [box(W - w - MARGIN, H - h - MARGIN - room, w, h + room), box(MARGIN, H - h - MARGIN - room, w, h + room),
      box(W - w - MARGIN, MARGIN, w, h + room), box(MARGIN, MARGIN, w, h + room)];
    const works = (/** @type {number} */ d) => {
      const k = { ...keep, top: keep.top - d, bottom: keep.bottom - d };
      return d >= lo && d <= hi && k.top >= 0 && k.bottom <= H && corners.some((c) => !meets(c, k));
    };
    const band = h + 2 * MARGIN + room;
    const tries = [0, (keep.top + keep.bottom) / 2 - H / 2, keep.bottom - (H - band), keep.top - MARGIN, keep.top - band];
    const delta = tries.find(works) ?? Math.max(lo, Math.min(hi, keep.top - MARGIN));
    if (Math.abs(delta) >= 1) scrollBy({ top: delta, behavior: 'instant' });
  }

  /** The panel's corner: clear of the target and reveal regions, then of as few controls as it can (bottom right,
   * top right, bottom left, top left). Scrolling and resizing keep the corner while it stays clear. */
  let corner = -1;
  function panelBox(/** @type {Box | null} */ keep, /** @type {Box[]} */ controls, keepCorner = false) {
    const W = document.documentElement.clientWidth, H = innerHeight, w = panel.offsetWidth, h = panel.offsetHeight;
    const spots = [box(W - w - MARGIN, H - h - MARGIN, w, h), box(W - w - MARGIN, MARGIN, w, h), box(MARGIN, H - h - MARGIN, w, h), box(MARGIN, MARGIN, w, h)];
    const clear = spots.map((s) => !keep || !meets(s, keep));
    if (!(keepCorner && corner >= 0 && clear[corner])) {
      const covered = spots.map((s) => controls.filter((r) => meets(s, r)).length);
      corner = [0, 1, 2, 3].sort((a, b) => Number(clear[b]) - Number(clear[a]) || covered[a] - covered[b] || a - b)[0];
    }
    return spots[corner];
  }

  /** Docks the panel and finds the guide its place. */
  function arrange(glide = true, keepCorner = false) {
    const step = steps[index];
    const { el, target, reveal: extra } = keepOf(step);
    const keep = target || extra.length ? union([...(target ? [target] : []), ...extra]) : null;
    const { text, controls } = obstacles({ exclude: [layer] });
    const p = panelBox(keep, controls, keepCorner);
    const W = document.documentElement.clientWidth, H = innerHeight;
    const bounds = box(4, 4, W - 8, H - 8);
    const blocked = [...text, ...controls, ...(target ? [grow(target, 4)] : [])];
    const size = perch.offsetWidth || 72;
    standBox = target ? spotBeside(target, size, [...blocked, grow(p, 4)], bounds) : null;
    perchAt = standBox ? null : spotOnPanel(p, size, blocked, panelContents(panel), bounds, perchAt);
    where = standBox ? 'target' : perchAt ? 'panel' : null;
    const at = perchAt ?? { x: p.right - p.left - size - 10, y: 22 - size };
    tour.moveTo(p.left + at.x, p.top + at.y, { panelAt: { x: p.left, y: p.top }, alone: !perchAt, target: target ? new DOMRect(target.left, target.top, target.right - target.left, target.bottom - target.top) : null, glide });
    stand.hidden = !standBox;
    if (standBox) Object.assign(stand.style, { left: `${standBox.left}px`, top: `${standBox.top}px` });
    return { el, target };
  }
  let settling = 0;
  /** After scrolling or resizing settles, everything is measured again; meanwhile the guide beside the target steps
   * out of sight, since the page moves under it. */
  const rearrange = () => {
    if (!active) return;
    stand.hidden = true;
    clearTimeout(settling);
    settling = window.setTimeout(() => { if (active) { arrange(false, true); cueStand(); } }, 160);
  };
  // The panel grows when a step is done; it stays whole on screen.
  const resized = new ResizeObserver(() => rearrange());

  /** The standing guide points at the target from where it stands. */
  function cueStand() {
    const { target } = keepOf(steps[index]);
    if (standBox && target) standing?.show('point', directionTo(standBox, target));
  }

  /** The guide's part in a step: hello on the first, then a demonstration if asked, then point at the target (or,
   * for `present`, an open paw beside it). */
  async function cue(/** @type {TutorialStep} */ step, /** @type {Box | null} */ target) {
    const serial = ++cueSerial;
    const guide = where === 'target' ? standing : null;
    if (!greeted) {
      greeted = true;
      tour.pose('wave');
      await guide?.play('greet');
      if (serial !== cueSerial) return;
    }
    if (guide && step.action && DEMOS.includes(step.action)) {
      await guide.play(step.action);
      if (serial !== cueSerial) return;
    }
    if (where === 'target' && target && standBox) {
      if (step.action === 'present') guide?.play(standBox.left > target.right - 1 ? 'present-left' : 'present-right');
      else { guide?.again(); guide?.show('point', directionTo(standBox, target)); }
    }
    tour.pose(target ? 'point' : 'idle');
  }

  function markDone() {
    if (!active || done.has(index)) return;
    done.add(index);
    render();
    cueSerial++;
    tour.pose('happy');
    if (where === 'target') standing?.show('happy');
  }

  /** Listens for what the step asks the visitor to do: see `done` in README.md. */
  function watch(/** @type {TutorialStep} */ step, /** @type {HTMLElement | null} */ el) {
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
      const observer = new MutationObserver(() => { if (acted && want.when?.()) markDone(); });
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
    render();
    reveal(step);
    clearTimeout(settling);
    const { el, target } = arrange();
    watch(step, el);
    cue(step, target);
  }

  function start(at = 0) {
    if (!active) returnFocus = document.activeElement;
    active = true;
    done.clear();
    greeted = false;
    layer.hidden = false;
    standing ??= mountGuide(stand, character);
    tour.show();
    addEventListener('resize', rearrange);
    addEventListener('scroll', rearrange, true);
    resized.observe(panel);
    go(at);
    panel.focus({ preventScroll: true });
  }

  async function stop() {
    if (!active) return;
    active = false;
    cueSerial++;
    clearTimeout(settling);
    for (const off of unwatch) off();
    unwatch = [];
    removeEventListener('resize', rearrange);
    removeEventListener('scroll', rearrange, true);
    resized.disconnect();
    stand.hidden = true;
    await tour.hide();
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
    state: () => ({ active, step: index, total: steps.length, done: done.has(index), pinned: tour.pinned, guide: active ? where : null, pose: tour.currentPose }),
    /** For tests: the guide's box (if shown), the panel and the step's target and reveal regions, on screen now. */
    geometry() {
      const g = where === 'target' ? stand : where === 'panel' ? perch : null;
      const { target, reveal: extra } = keepOf(steps[index]);
      return { guide: g ? g.getBoundingClientRect().toJSON() : null, panel: panel.getBoundingClientRect().toJSON(), target: target?.toJSON() ?? null, reveal: extra.map((r) => r.toJSON()) };
    },
  };
}
