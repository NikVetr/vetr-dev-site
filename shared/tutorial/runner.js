// Runs an app's tutorial from its list of steps (the format is in README.md). Each step's words live in the tour panel
// (shared/tour-guide/: Back, Next, Restart, End, a step counter, drag and the keyboard), which docks beside
// the step's target or in a corner clear of it and anything else the step asks the reader to look at (`reveal`),
// scrolling them into view first. The app's guide peeks from behind the panel, from the edge that faces the target,
// and looks at it; it never covers visible text, a control, the target or the reveal regions (./placement.js), and
// stays out of sight where no edge has room. The guide can be petted with a pointer or keyboard. Every
// instruction is in the panel. A step can wait for the visitor to do something; once they have, the panel says so
// and Next becomes the primary button. Nothing advances by itself.
import { createTourGuide } from '../tour-guide/tour-guide.js';
import { arrangeBeside, box, meets, obstacles, panelContents, peekSpot, union } from './placement.js';
import { stylesheets } from './styles.js';

const MARGIN = 12;
const ROOM = 64;   // past the panel's edge, for the guide's head

/** @typedef {import('./tutorial.js').TutorialStep} TutorialStep */
/** @typedef {import('./placement.js').Box} Box */

/**
 * @param {{guide: 'pipsqueak' | 'monte' | 'carlo', name: string, steps: TutorialStep[], guided?: boolean, onActive: (on: boolean) => void}} options name: the app or page
 */
export async function createTutorial({ guide: character, name, steps, guided = false, onActive }) {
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
    guide: character, panel, area: viewport, label: guided ? 'Tour' : 'Tutorial', restart: guided ? 'last' : 'always',
    onBack: () => go(index - 1), onNext: next, onEnd: () => stop(), onReplay: () => start(),
    onGuideReady: () => { if (active) arrange(false, !guided); }, onMoved: () => { if (active) arrange(false, true); },
  });
  panel.setAttribute('aria-label', `Tutorial: ${name}`);
  tour.body.innerHTML = '<h2 class="tutorial-title"></h2><div class="tutorial-text"></div><p class="tutorial-done"></p>';
  const title = /** @type {HTMLElement} */ (panel.querySelector('.tutorial-title'));
  const text = /** @type {HTMLElement} */ (panel.querySelector('.tutorial-text'));
  const doneLine = /** @type {HTMLElement} */ (panel.querySelector('.tutorial-done'));

  let index = 0, active = false;
  const done = new Map();
  /** @type {Element | null} */
  let returnFocus = null;
  /** @type {(() => void)[]} */
  let unwatch = [];
  const reset = document.createElement('button');
  if (guided) {
    layer.classList.add('tutorial-guided');
    reset.type = 'button';
    reset.className = 'tour-step-reset';
    reset.textContent = 'Reset step';
    reset.title = 'Show this step again and keep your work';
    reset.onclick = () => {
      done.delete(index);
      steps[index].reset?.();
      go(index);
    };
    tour.head.append(reset);
  }
  /** @type {Element | null} */
  let highlighted = null;
  function highlight(/** @type {Element | null} */ el) {
    if (highlighted === el) return;
    if (highlighted && !panel.contains(highlighted)) resized.unobserve(highlighted);
    highlighted?.removeAttribute('data-tour-target');
    highlighted = el;
    el?.setAttribute('data-tour-target', '');
    if (el && !panel.contains(el)) resized.observe(el);
  }

  const targetOf = (/** @type {TutorialStep} */ step) => {
    const t = typeof step.target === 'function' ? step.target() : step.target ? document.querySelector(step.target) : null;
    return t instanceof Element && t.getClientRects().length ? t : null;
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
    // Workspaces often scroll a sidebar or panel independently of the page.
    if (guided) {
      const el = targetOf(step);
      highlight(el);
      el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    }
    const { target, reveal: extra } = keepOf(step);
    if (!target && !extra.length) return;
    let keep = union([...(target ? [target] : []), ...extra]);
    const W = document.documentElement.clientWidth, H = innerHeight, w = panel.offsetWidth, h = panel.offsetHeight;
    if (guided && target && keep.bottom - keep.top + h + MARGIN * 2 > H) keep = target;
    const lo = -scrollY, hi = Math.max(0, document.documentElement.scrollHeight - H - scrollY);   // how far the page can scroll
    const room = ROOM;
    const corners = [box(W - w - MARGIN, H - h - MARGIN - room, w, h + room), box(MARGIN, H - h - MARGIN - room, w, h + room),
      box(W - w - MARGIN, MARGIN, w, h + room), box(MARGIN, MARGIN, w, h + room)];
    const pad = guided ? 32 : 0;
    const works = (/** @type {number} */ d) => {
      const k = { ...keep, top: keep.top - d, bottom: keep.bottom - d };
      return d >= lo && d <= hi && k.top >= pad && k.bottom <= H - pad && corners.some((c) => !meets(c, k));
    };
    const band = h + 2 * MARGIN + room;
    const tries = [0, (keep.top + keep.bottom) / 2 - H / 2, keep.bottom - (H - band), keep.top - Math.max(pad, MARGIN), keep.top - band];
    const delta = tries.find(works) ?? Math.max(lo, Math.min(hi, keep.top - Math.max(pad, MARGIN)));
    if (Math.abs(delta) >= 1) scrollBy({ top: delta, behavior: 'instant' });
    // A sticky header can still be in front of an otherwise visible control.
    if (guided && target) {
      const el = targetOf(step);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (hit && !el.contains(hit) && !layer.contains(hit)) el.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }

  /** Docks the panel, or keeps it where the visitor put it, and finds the guide an edge to peek from. The corner is
   * clear of the target and reveal regions, then has room for the guide, then covers as few controls as it can
   * (bottom right, top right, bottom left, top left). Scrolling and resizing keep the corner while it stays clear. */
  let corner = -1;
  /** @type {Box | null} */
  let home = null;
  function arrange(glide = true, keepCorner = false) {
    const step = steps[index];
    const { el, target, reveal: extra } = keepOf(step);
    const keep = target || extra.length ? union([...(target ? [target] : []), ...extra]) : null;
    const { text, controls } = obstacles({ exclude: [layer] });
    const W = document.documentElement.clientWidth, H = innerHeight, w = panel.offsetWidth, h = panel.offsetHeight;
    const geometry = tour.geometry, inside = panelContents(panel), bounds = box(4, 4, W - 8, H - 8);
    if (guided) {
      const last = index === steps.length - 1;
      const action = done.has(index) ? panel.querySelector(last ? '[data-tour="end"]' : '[data-tour="next"]') : el ?? reset;
      highlight(action);
      const options = { geometry, inside, bounds, blocked: [...text, ...controls], target, reveal: extra, w, h };
      // Keep a stable home within a step. A newly exposed control or taller
      // confirmation may need room, especially on a narrow screen.
      let p = home && box(Math.min(home.left, W - w - MARGIN), Math.min(home.top, H - h - MARGIN), w, h);
      if (!p || !keepCorner || (target && meets(p, target))) {
        p = arrangeBeside(options).panel;
        if (target && meets(p, target) && extra.length) p = arrangeBeside({ ...options, reveal: [] }).panel;
      }
      home = p;
      const actual = panel.getBoundingClientRect(), dest = tour.pinned ? actual : p;
      let aim = action?.getBoundingClientRect();
      if (aim && panel.contains(action)) {
        aim = new DOMRect(dest.left + aim.left - actual.left, dest.top + aim.top - actual.top, aim.width, aim.height);
        if (target) extra.push(target);
      }
      const spot = geometry && peekSpot({ ...options, geometry, panel: dest, target: aim, prefer: keepCorner ? tour.spot : null });
      tour.moveTo(p.left, p.top, { spot, glide, target: aim });
      return { el };
    }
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
    done.set(index, steps[index].reaction ?? 'Done.');
    render();
    if (guided) arrange(true, true);
  }

  function stopWatching() {
    for (const off of unwatch) off();
    unwatch = [];
  }

  /** Listens for what the step asks the visitor to do: see `done` in README.md. */
  function watch(/** @type {TutorialStep} */ step, /** @type {Element | null} */ el) {
    const want = step.done;
    if (!want || done.has(index)) return;
    // After the app has handled the event and drawn its result.
    let watching = true, frame = 0;
    const complete = () => { if (watching && (!want.when || want.when())) markDone(); };
    const check = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; complete(); });
    };
    unwatch.push(() => { watching = false; cancelAnimationFrame(frame); });
    const within = (/** @type {Event} */ e) => {
      const node = /** @type {Element} */ (e.target);
      return want.at ? node.closest(want.at) : (guided ? targetOf(step) : el)?.contains(node);
    };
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
      const observer = new MutationObserver(() => { if (acted) complete(); });
      observer.observe(node, { attributes: true, childList: true, subtree: true, characterData: true });
      unwatch.push(() => observer.disconnect());
    }
    if (want.when && !want.on && want.when()) markDone();
  }

  function render() {
    const step = steps[index];
    const ready = !step.done || done.has(index);
    tour.update({ index, total: steps.length, ready, canAdvance: !guided || ready });
    title.textContent = step.title ?? '';
    title.hidden = !step.title;
    text.innerHTML = step.text;
    doneLine.innerHTML = done.has(index) ? `<span aria-hidden="true">✓ </span>${done.get(index)}` : '';
  }

  function next() {
    if (index < steps.length - 1 && (!guided || !steps[index].done || done.has(index))) go(index + 1);
  }

  function go(/** @type {number} */ i) {
    if (!active) return;
    stopWatching();
    const focused = panel.contains(document.activeElement);
    index = Math.max(0, Math.min(steps.length - 1, i));
    const step = steps[index];
    step.prepare?.();
    render();
    reveal(step);
    clearTimeout(settling);
    const { el } = arrange();
    watch(step, el);
    if (guided && focused) panel.focus({ preventScroll: true });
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
    if (guided) document.addEventListener('click', rearrange, true);
    if (guided) resized.observe(document.body);
    resized.observe(panel);
    go(at);
    panel.focus({ preventScroll: true });
  }

  async function stop() {
    if (!active) return;
    active = false;
    highlight(null);
    clearTimeout(settling);
    stopWatching();
    removeEventListener('resize', rearrange);
    removeEventListener('scroll', rearrange, true);
    document.removeEventListener('click', rearrange, true);
    resized.disconnect();
    await tour.hide();
    if (active) return;
    layer.hidden = true;
    onActive(false);
    if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
  }

  panel.addEventListener('keydown', (e) => {
    if (/** @type {HTMLElement} */ (e.target).closest('input, textarea, select')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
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
