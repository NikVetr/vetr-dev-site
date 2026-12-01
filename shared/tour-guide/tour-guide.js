// What the site's guided tours and app tutorials share: the tour panel, the card of text with Back and Next, and the
// guide who peeks from behind it (shared/tutorial/peek.js). The guide lives behind the panel and moves only with it:
// its head and paws show over the edge of the panel that faces the step's target, and it looks at the target, while
// its eyes follow the mouse. When the target moves to another side, it ducks back and comes out at that edge.
//
// The tour says where the panel goes for each step and where the guide peeks (shared/tutorial/placement.js decides
// both, so that neither covers what it should not). Moving to a step, the panel glides along one eased path (the
// motion shows where the tour went); with motion off it is placed at once. The visitor can drag the panel by its
// header, with a mouse, pen or finger, or focus the grip and use the arrow keys (Shift for bigger steps); once moved,
// it stays at that place on screen for the following steps until Snap back returns it to the tour's place.
import { createPeekGuide } from '../tutorial/peek.js';
import { replayEntrance } from '../tutorial/offer.js';
import { deviceReducesMotion, motionEnabled } from '../motion.js';

const GAP = 8;
const EASE = 'cubic-bezier(0.45, 0, 0.25, 1)';

/** @typedef {{left: number, top: number, width: number, height: number}} Area */
/** @typedef {{x: number, y: number}} Point */
/** @typedef {import('../tutorial/peek.js').Spot} Spot */

const translate = (/** @type {Point} */ p) => `translate(${p.x}px, ${p.y}px)`;
/** Where an element's transform has it now, mid-animation included. */
function shown(/** @type {HTMLElement} */ el) {
  const t = getComputedStyle(el).transform;
  if (!t || t === 'none') return { x: 0, y: 0 };
  const m = new DOMMatrixReadOnly(t);
  return { x: m.m41, y: m.m42 };
}
const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));

/**
 * @param {HTMLElement} unit an empty, absolutely positioned element; it holds the panel and the guide
 * @param {{guide?: 'pipsqueak' | 'monte' | 'carlo', panel: HTMLElement, area: () => Area, label?: string,
 *   restart?: 'last' | 'always', onBack: () => void, onNext: () => void, onEnd: () => void, onReplay: () => void,
 *   onGuideReady?: () => void, onMoved?: () => void}} options
 *   guide: who peeks from behind the panel; area: the visible box the panel stays inside, in the unit's own
 *   coordinates; label: 'Tour' or 'Tutorial'; restart: whether the restart button shows on every step or only on the
 *   last; onGuideReady: the guide's drawing has loaded, so the tour can choose where it peeks; onMoved: the visitor
 *   has moved the panel, or snapped it back, so the tour can choose again
 */
export function createTourGuide(unit, { guide: rigName, panel, area, label = 'Tour', restart = 'last', onBack, onNext, onEnd, onReplay, onGuideReady, onMoved }) {
  unit.classList.add('tour-unit');
  unit.hidden = true;
  panel.classList.add('tour-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', label);
  panel.tabIndex = -1;
  panel.innerHTML = `<div class="tour-panel-head">
  <span tabindex="0" role="group" class="tour-grip" aria-label="Move the tour panel with arrow keys. Hold Shift for larger steps." aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight" title="Drag the header, or focus here and use arrow keys. Hold Shift for larger steps."><span aria-hidden="true">⠿</span></span>
  <p class="tour-panel-step"></p>
  <button type="button" class="tour-snap" hidden title="Put the panel back beside what the tour is showing"><span aria-hidden="true">↩</span> Snap back</button>
</div>
<div class="tour-panel-body" aria-live="polite"></div>
<div class="tour-panel-nav">
  <span class="tour-panel-pair"><button type="button" data-tour="back">← Back</button><button type="button" data-tour="next">Next →</button></span>
  <span class="tour-panel-pair tour-panel-ends"><button type="button" data-tour="replay" hidden>↺ ${restart === 'always' ? 'Restart' : 'Replay'}</button><button type="button" data-tour="end">End ${label.toLowerCase()}</button></span>
</div>`;
  const $ = (/** @type {string} */ s) => /** @type {HTMLElement} */ (panel.querySelector(s));
  const head = $('.tour-panel-head'), grip = $('.tour-grip'), snap = $('.tour-snap'), stepLabel = $('.tour-panel-step');
  const back = /** @type {HTMLButtonElement} */ ($('[data-tour="back"]')), next = /** @type {HTMLButtonElement} */ ($('[data-tour="next"]'));
  const replay = $('[data-tour="replay"]'), end = $('[data-tour="end"]');

  let at = { x: 0, y: 0 };       // where the panel is going (or is)
  /** @type {{x: number, y: number, area: Area, spot: Spot | null, target: DOMRect | null} | null} */
  let home = null;               // the tour's place for the panel, and how it was asked for
  let pinned = /** @type {Point|null} */ (null); // where the visitor put the panel, from the area's corner
  let handlingGrip = false;
  let settled = 0;
  let entering = /** @type {AbortController|null} */ (null);
  let entranceDone = Promise.resolve();
  let hasStarted = false;
  let closing = /** @type {Promise<void> | null} */ (null);
  let stepIndex = -1;
  let fresh = true;              // just shown: the first placement does not glide
  let moving = /** @type {Animation|null} */ (null);
  let exitController = /** @type {AbortController|null} */ (null);
  /** @type {ReturnType<typeof createPeekGuide> | null} */
  let peek = null;

  /** Keeps the panel inside the area. */
  function within(/** @type {Point} */ p, /** @type {Area} */ a) {
    return { x: clamp(p.x, a.left + GAP, a.left + a.width - GAP - panel.offsetWidth), y: clamp(p.y, a.top + GAP, a.top + a.height - GAP - panel.offsetHeight) };
  }
  function showAtRest() {
    if (!home || moving || entering || handlingGrip || unit.hidden || closing) return;
    const { spot, target } = home;
    const look = target ? { x: target.x + target.width / 2 - at.x, y: target.y + target.height / 2 - at.y } : null;
    peek?.setStep(stepIndex);
    peek?.show(spot, look);
  }
  /** Moves the panel, and the guide behind it, to `p`, gliding along one eased path unless told not to. */
  function go(/** @type {Point} */ p, /** @type {boolean} */ glide) {
    p = { x: Math.round(p.x), y: Math.round(p.y) };
    if (p.x === at.x && p.y === at.y) return;
    const from = shown(unit);
    moving?.cancel();
    moving = null;
    at = p;
    unit.style.transform = translate(p);
    const d = Math.hypot(p.x - from.x, p.y - from.y);
    if (!glide || !motionEnabled() || d < 1) return;
    const duration = Math.min(900, 350 + 0.45 * d);
    peek?.show(null, null, Math.min(360, duration * 0.7));
    const run = moving = unit.animate([{ transform: translate(from) }, { transform: translate(p) }], { duration, easing: EASE });
    run.finished.then(() => {
      if (moving !== run) return;
      moving = null;
      showAtRest();
    }, () => {});
  }
  function pin(/** @type {Point} */ p) {
    entering?.abort();
    clearTimeout(settled);
    if (!handlingGrip) peek?.show(null, null);
    handlingGrip = true;
    const a = area();
    const q = within(p, a);
    pinned = { x: q.x - a.left, y: q.y - a.top };
    go(q, false);
    snap.hidden = false;
    unit.classList.add('tour-pinned');
  }

  function releaseGrip() {
    handlingGrip = false;
    onMoved?.();
  }

  // Dragging by the panel's header moves the panel and its guide; buttons in it other than the grip keep their clicks.
  head.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || /** @type {HTMLElement} */ (event.target).closest('button, a')) return;
    event.preventDefault();
    if (grip.contains(/** @type {Node} */ (event.target))) grip.focus({ preventScroll: true });
    head.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY, at: shown(unit) };
    let moved = false;
    const move = (/** @type {PointerEvent} */ e) => {
      if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 3) return;
      moved = true;
      unit.classList.add('tour-dragging');
      pin({ x: start.at.x + e.clientX - start.x, y: start.at.y + e.clientY - start.y });
    };
    const done = () => {
      unit.classList.remove('tour-dragging');
      head.removeEventListener('pointermove', move);
      head.removeEventListener('pointerup', done);
      head.removeEventListener('pointercancel', done);
      if (moved) releaseGrip();
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', done);
    head.addEventListener('pointercancel', done);
  });
  // The keyboard's way to move it: arrows on the grip (the tour's own arrow keys do not see these).
  grip.addEventListener('keydown', (event) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!d) return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? 64 : 16;
    pin({ x: at.x + d[0] * step, y: at.y + d[1] * step });
    settled = window.setTimeout(releaseGrip, 250);
  });
  snap.addEventListener('click', () => {
    pinned = null;
    snap.hidden = true;
    unit.classList.remove('tour-pinned');
    if (home) go({ x: home.x, y: home.y }, true);
    onMoved?.();
    grip.focus({ preventScroll: true });
  });
  back.addEventListener('click', onBack);
  next.addEventListener('click', onNext);
  end.addEventListener('click', onEnd);
  replay.addEventListener('click', onReplay);

  const guide = {
    unit, panel,
    /** The step's content goes here. */
    body: $('.tour-panel-body'),
    /** For a demo's own header controls. */
    head,
    /** Step label and buttons: Back off on the first step, Next off on the last, which offers Replay and Done instead
     * of End tour. Next is the primary button once the step is done or asks for nothing. */
    update({ index, total, ready }) {
      if (stepIndex >= 0 && index !== stepIndex) entering?.abort();
      stepIndex = index;
      const last = index === total - 1;
      stepLabel.textContent = `Step ${index + 1} of ${total}`;
      back.disabled = index === 0;
      next.disabled = last;
      next.classList.toggle('primary', ready && !last);
      replay.hidden = restart !== 'always' && !last;
      end.textContent = last ? 'Done' : `End ${label.toLowerCase()}`;
      end.classList.toggle('primary', last);
    },
    /**
     * Where the panel goes (its top-left corner), and where the guide peeks from behind it. While the visitor has
     * the panel pinned, it stays at their place on screen instead.
     * @param {number} x @param {number} y
     * @param {{area?: Area, spot?: Spot | null, target?: DOMRect | null, glide?: boolean}} [options] area: the
     *   visible box (default `area()`); spot: where the guide peeks, relative to the panel's corner, or null to keep
     *   it out of sight (shared/tutorial/placement.js); target: what the guide looks at, in the unit's coordinates
     */
    moveTo(x, y, { area: a = area(), spot = null, target = null, glide = true } = {}) {
      if (closing) return;
      home = { x, y, area: a, spot, target };
      const p = pinned ? within({ x: a.left + pinned.x, y: a.top + pinned.y }, a) : { x, y };
      go(p, glide && !fresh && !entering);
      fresh = false;
      showAtRest();
    },
    /** Shows the panel, easing in (at once with motion off); the guide's drawing loads with the first. */
    show(/** @type {import('../tutorial/offer-entrance.js').Entrance} */ entrance = undefined, start = false) {
      if (rigName && !peek) peek = createPeekGuide(unit, rigName, { onReady: () => onGuideReady?.() });
      if (start) {
        if (hasStarted && rigName && motionEnabled()) entrance ??= replayEntrance(rigName);
        hasStarted = true;
        pinned = null;
        snap.hidden = true;
        unit.classList.remove('tour-pinned');
        stepIndex = -1;
        fresh = true;
      }
      if (closing && !start && !entrance) return;
      exitController?.abort();
      closing = null;
      if (!unit.hidden && !entrance && !start) return;
      unit.hidden = false;
      fresh = true;
      peek?.track(true);
      if (entrance) {
        const previous = entering ? entranceDone : null;
        entering?.abort();
        moving?.cancel();
        moving = null;
        peek?.reset();
        const controller = entering = new AbortController();
        const resize = () => controller.abort();
        const motionChange = () => { if (!motionEnabled()) controller.abort(); };
        window.addEventListener('resize', resize, { once: true });
        deviceReducesMotion.addEventListener('change', motionChange);
        const begin = () => controller.signal.aborted ? Promise.resolve() : entrance(panel, controller.signal);
        entranceDone = (previous ? previous.then(begin) : begin()).catch(console.error).finally(() => {
          window.removeEventListener('resize', resize);
          deviceReducesMotion.removeEventListener('change', motionChange);
          if (entering !== controller) return;
          entering = null;
          showAtRest();
        });
      } else if (motionEnabled()) unit.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    },
    /** Hang from the bottom rim and drag the whole panel below the viewport. */
    hide() {
      if (unit.hidden || closing) return closing ?? Promise.resolve();
      const stillOffscreen = entering && getComputedStyle(panel).opacity === '0';
      stepIndex = -1;
      entering?.abort();
      if (moving) {
        at = shown(unit);
        unit.style.transform = translate(at);
        moving.cancel();
        moving = null;
      }
      clearTimeout(settled);
      handlingGrip = false;
      peek?.track(false);
      const gone = () => { unit.hidden = true; peek?.reset(); };
      const rect = unit.getBoundingClientRect();
      const offscreen = rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth;
      if (offscreen || stillOffscreen || !peek || !motionEnabled() || document.hidden) { gone(); return Promise.resolve(); }

      const controller = exitController = new AbortController();
      const transform = unit.style.transform;
      // Clip outgoing artwork to the viewport without extending the page or scrolling its controls.
      const clip = document.createElement('div');
      clip.className = 'tour-departure';
      unit.before(clip);
      clip.append(unit);
      const origin = clip.getBoundingClientRect();
      unit.style.transform = translate({ x: rect.left - origin.left, y: rect.top - origin.top });
      unit.inert = true;
      let travel;
      const cleanup = () => {
        travel?.cancel();
        if (unit.parentElement === clip) {
          clip.replaceWith(unit);
          unit.style.transform = transform;
          unit.inert = false;
          peek.reset();
        }
      };
      const finish = () => controller.abort();
      const motionChange = () => { if (!motionEnabled()) finish(); };
      const visibility = () => { if (document.hidden) finish(); };
      controller.signal.addEventListener('abort', cleanup, { once: true });
      window.addEventListener('resize', finish);
      document.addEventListener('visibilitychange', visibility);
      deviceReducesMotion.addEventListener('change', motionChange);
      const slide = (from, to, duration, easing) => {
        travel = unit.animate([{ translate: `0px ${from}px` }, { translate: `0px ${to}px` }], { duration, easing, fill: 'forwards' });
        return travel.finished.catch(() => {});
      };
      const depart = async () => {
        // Make room to see the paws take hold when the panel starts at the foot of the screen.
        const lift = Math.min(0, innerHeight - rect.bottom - 98);
        if (lift < 0) await slide(0, lift, 220, 'ease-out');
        if (controller.signal.aborted) return;
        await peek.hangForExit(controller.signal);
        if (controller.signal.aborted) return;
        travel?.cancel();
        clip.dataset.action = 'drag-down';
        await slide(lift, innerHeight - rect.top + 12, 720, 'cubic-bezier(.50,0,.85,.55)');
      };
      const close = depart().catch(console.error).finally(() => {
        window.removeEventListener('resize', finish);
        document.removeEventListener('visibilitychange', visibility);
        deviceReducesMotion.removeEventListener('change', motionChange);
        controller.signal.removeEventListener('abort', cleanup);
        cleanup();
        if (exitController === controller) exitController = null;
        if (closing !== close) return;
        gone();
        closing = null;
      });
      return closing = close;
    },
    /** The guide's measured edges, once its drawing has loaded (for shared/tutorial/placement.js). */
    get geometry() { return peek?.geometry ?? null; },
    /** Where the guide peeks now, relative to the panel's corner: its edge and canvas corner, or null. */
    get spot() { return peek?.spot ?? null; },
    /** The visible guide on screen, past the panel's edge and over it, or null. */
    guideBoxes() {
      const b = peek?.boxes();
      if (!b) return null;
      const p = panel.getBoundingClientRect();
      const s = (/** @type {{left: number, top: number, right: number, bottom: number}} */ r) => ({ left: r.left + p.left, top: r.top + p.top, right: r.right + p.left, bottom: r.bottom + p.top });
      return { out: s(b.out), over: s(b.over) };
    },
    get pinned() { return !!pinned; },
  };
  return guide;
}
