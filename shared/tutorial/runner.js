// Runs an app's tutorial from its list of steps (the format is in README.md). Each step's words live in the tour panel
// (shared/tour-guide/: Back, Next, Restart, End, a step counter, drag and the keyboard), which docks in a corner of
// the screen clear of the step's target and of anything else the step asks the reader to look at (`reveal`),
// scrolling them into view first. The app's guide peeks from behind the panel, from the edge that faces the target,
// and looks at it; it never covers visible text, a control, the target or the reveal regions (./placement.js), and
// stays out of sight where no edge has room. The guide can be petted with a pointer or keyboard. Every
// instruction is in the panel. A step can wait for the visitor to do something; once they have, the panel says so
// and Next becomes the primary button. Nothing advances by itself.
import { createTourGuide } from '../tour-guide/tour-guide.js';
import { box, meets, obstacles, panelContents, peekSpot, union } from './placement.js';
import { stylesheets } from './styles.js';

const MARGIN = 12;
const ROOM = 64;   // past the panel's edge, for the guide's head

/** @typedef {import('./tutorial.js').TutorialStep} TutorialStep */
/** @typedef {import('./placement.js').Box} Box */

/**
 * @param {{guide: 'pipsqueak' | 'monte' | 'carlo', name: string, steps: TutorialStep[], onActive: (on: boolean) => void}} options name: the app or page
 */
export async function createTutorial({ guide: character, name, steps, onActive }) {
  await stylesheets();
  const layer = document.createElement('div');
  layer.className = 'tutorial-layer';
  layer.hidden = true;
  layer.innerHTML = '<div class="tour-unit"><div class="tutorial-panel"></div></div>';
  document.body.append(layer);
  const panel = /** @type {HTMLElement} */ (layer.querySelector('.tutorial-panel'));
  panel.dataset.guide = character;
  const viewport = () => ({ left: 0, top: 0, width: document.documentElement.clientWidth, height: innerHeight });
  const tour = createTourGuide(/** @type {HTMLElement} */ (layer.querySelector('.tour-unit')), {
    guide: character, panel, area: viewport, label: 'Tutorial', restart: 'always',
    onBack: () => go(index - 1), onNext: () => go(index + 1), onEnd: () => stop(), onReplay: () => start(),
    onGuideReady: () => { if (active) arrange(false, true); }, onMoved: () => { if (active) arrange(false, true); },
  });
  panel.setAttribute('aria-label', `Tutorial: ${name}`);
  tour.body.innerHTML = '<h2 class="tutorial-title"></h2><div class="tutorial-text"></div><p class="tutorial-done"></p>';
  const title = /** @type {HTMLElement} */ (panel.querySelector('.tutorial-title'));
  const text = /** @type {HTMLElement} */ (panel.querySelector('.tutorial-text'));
  const doneLine = /** @type {HTMLElement} */ (panel.querySelector('.tutorial-done'));

  let index = 0, active = false;
  const done = new Set();
  /** @type {Element | null} */
  let returnFocus = null;
  /** @type {(() => void)[]} */
  let unwatch = [];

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
    const room = ROOM;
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

  /** Docks the panel, or keeps it where the visitor put it, and finds the guide an edge to peek from. The corner is
   * clear of the target and reveal regions, then has room for the guide, then covers as few controls as it can
   * (bottom right, top right, bottom left, top left). Scrolling and resizing keep the corner while it stays clear. */
  let corner = -1;
  function arrange(glide = true, keepCorner = false) {
    const step = steps[index];
    const { el, target, reveal: extra } = keepOf(step);
    const keep = target || extra.length ? union([...(target ? [target] : []), ...extra]) : null;
    const { text, controls } = obstacles({ exclude: [layer] });
    const W = document.documentElement.clientWidth, H = innerHeight, w = panel.offsetWidth, h = panel.offsetHeight;
    const geometry = tour.geometry, inside = panelContents(panel), bounds = box(4, 4, W - 8, H - 8);
    const spotFor = (/** @type {Box} */ p, /** @type {import('./peek.js').Spot | null} */ prefer = null) => (geometry
      ? peekSpot({ geometry, panel: p, target, reveal: extra, blocked: [...text, ...controls], inside, bounds, prefer }) : null);
    const corners = [box(W - w - MARGIN, H - h - MARGIN, w, h), box(W - w - MARGIN, MARGIN, w, h), box(MARGIN, H - h - MARGIN, w, h), box(MARGIN, MARGIN, w, h)];
    const clear = corners.map((c) => !keep || !meets(c, keep));
    if (!(keepCorner && corner >= 0 && clear[corner])) {
      const spots = corners.map(c => spotFor(c));
      const covered = corners.map((c) => controls.filter((r) => meets(c, r)).length);
      corner = [0, 1, 2, 3].sort((a, b) => Number(clear[b]) - Number(clear[a])
        || Number(!!spots[b]) - Number(!!spots[a])
        || covered[a] - covered[b]
        || Number(!!spots[b]?.point) - Number(!!spots[a]?.point) || a - b)[0];
    }
    const p = corners[corner];
    const r = panel.getBoundingClientRect();
    const spot = spotFor(tour.pinned ? box(r.left, r.top, r.width, r.height) : p, keepCorner || tour.pinned ? tour.spot : null);
    tour.moveTo(p.left, p.top, { spot, glide, target: target ? new DOMRect(target.left, target.top, target.right - target.left, target.bottom - target.top) : null });
    return { el };
  }
  let settling = 0;
  /** After scrolling or resizing settles, everything is measured again. */
  const rearrange = () => {
    if (!active) return;
    clearTimeout(settling);
    settling = window.setTimeout(() => { if (active) arrange(false, true); }, 160);
  };
  // The panel grows when a step is done; it stays whole on screen.
  const resized = new ResizeObserver(() => rearrange());

  function markDone() {
    if (!active || done.has(index)) return;
    done.add(index);
    render();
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
    const { el } = arrange();
    watch(step, el);
  }

  function start(at = 0, entrance = undefined) {
    if (!active) returnFocus = document.activeElement;
    active = true;
    onActive(true);
    done.clear();
    layer.hidden = false;
    tour.show(entrance, true);
    addEventListener('resize', rearrange);
    addEventListener('scroll', rearrange, true);
    resized.observe(panel);
    go(at);
    panel.focus({ preventScroll: true });
  }

  async function stop() {
    if (!active) return;
    active = false;
    clearTimeout(settling);
    for (const off of unwatch) off();
    unwatch = [];
    removeEventListener('resize', rearrange);
    removeEventListener('scroll', rearrange, true);
    resized.disconnect();
    await tour.hide();
    if (active) return;
    layer.hidden = true;
    onActive(false);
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
    /** peek: the panel edge the guide peeks from, or null while it is out of sight. */
    state: () => ({ active, step: index, total: steps.length, done: done.has(index), pinned: tour.pinned, peek: active ? tour.spot?.edge ?? null : null }),
    /** For tests: the visible guide (past the panel's edge and over it), the panel and the step's target and reveal
     * regions, on screen now. */
    geometry() {
      const { target, reveal: extra } = keepOf(steps[index]);
      return { guide: tour.guideBoxes(), panel: panel.getBoundingClientRect().toJSON(), target: target?.toJSON() ?? null, reveal: extra.map((r) => r.toJSON()) };
    },
  };
}
