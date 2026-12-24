// An app's tutorial: the first-visit offer and the tutorial itself, from a list of steps (see README.md). The guide
// follows the app's section of the directory: Pipsqueak for Everyday tools, Monte for Academic tools and Carlo for
// Art. This module is all an app loads until a visitor sees the offer or asks for the tutorial; the rig, the runner
// and their styles load then. Any element with `data-tutorial-start` starts the tutorial, and `?tutorial` in the
// address starts it on arrival. Scripts and tests drive it through `window.vetrTutorial`.
import { APPS } from '../site-map.js';
import { markOffered, offered, offersAllowed, tutorialChanges } from './settings.js';

/**
 * @typedef {object} TutorialDone what the visitor does to complete a step
 * @property {'click' | 'input' | 'change'} [on] an event inside `at`, or inside the step's target
 * @property {string} [at] a selector for where `on` counts
 * @property {string} [watch] re-check `when` whenever this element changes (for results that arrive later); with
 *   `on`, only once the visitor has done that
 * @property {() => boolean} [when] the current goal. Without `on` it is checked at the
 *   start of the step and after every click, input and change
 *
 * @typedef {object} TutorialStep
 * @property {string | (() => Element | null)} [target] what the step is about; the guide peeks from the panel's edge
 *   facing it and looks at it
 * @property {string} [result] show this result instead of the input once a guided step succeeds
 * @property {string[]} [reveal] selectors for anything else the step asks the reader to look at; the panel keeps
 *   clear of them and of the target, which are scrolled into view first
 * @property {string} [title]
 * @property {string} text the instruction, as HTML
 * @property {() => void} [prepare] expose this step's controls on entry, Back and Reset step
 * @property {() => void} [reset] optional, non-destructive reset before preparing the step again
 * @property {{when: () => boolean, watch?: string, target: string | (() => Element | null), text: string, reveal?: string[]}} [requires] recovery when a prerequisite is missing
 * @property {TutorialDone} [done] omit for a step that only explains
 * @property {string} [reaction] said once the step is done (default "Done.")
 */

/** Generators with a status line and an output marked data-stale after edits.
 * @param {string} target @param {string} text @param {string} [output] */
export function generatedResult(target, text, output = '#result') {
  return {
    target, text, watch: '#status, #stale',
    when: () => !!document.querySelector(`${output}:not([hidden], [data-stale])`)
      && !!document.getElementById('status')?.textContent?.startsWith('Done'),
  };
}

const GUIDES = /** @type {const} */ ({ everyday: 'pipsqueak', academic: 'monte', art: 'carlo' });

/** The guide for an app, from its section of the directory. @param {string} appKey */
export function guideFor(appKey) {
  const app = APPS.find((a) => a.key === appKey);
  if (!app) throw new Error(`No app "${appKey}" in shared/site-map.js`);
  return GUIDES[app.group];
}

/** @param {string} app @param {string} [page] */
function nameOf(app, page) {
  const entry = APPS.find((a) => a.key === app);
  return (page && entry?.pages?.find((p) => p.key === page)?.name) || entry?.name || app;
}

/**
 * Offers the tutorial once to a visitor with Tutorials on: the guide peeks in from the edge of the screen. It waits
 * until the page has settled and is in view, and gives up if the visitor starts using the app first (it is offered
 * again on the next visit). Once shown, it is not offered again on its own until Tutorials is turned off and on.
 * @param {{app: string, page?: string, signal?: AbortSignal, start: (entrance?: import('./offer-entrance.js').Entrance) => unknown}} options page: a page inside the app with a tutorial of
 *   its own, offered separately
 */
export async function offerTutorial({ app, page, start, signal }) {
  const key = page ? `${app}/${page}` : app;
  const guide = guideFor(app);
  if (!offersAllowed() || offered(key)) return;
  let busy = false;
  const early = () => { busy = true; };
  for (const type of ['pointerdown', 'keydown', 'input', 'wheel', 'touchmove']) document.addEventListener(type, early, { capture: true, passive: true, once: true });
  /** @returns {Promise<void>} */
  const visible = () => document.hidden ? new Promise((r) => document.addEventListener('visibilitychange', r, { once: true })).then(visible) : Promise.resolve();
  const loaded = document.readyState === 'complete' ? Promise.resolve() : new Promise((r) => addEventListener('load', r, { once: true }));
  await loaded;
  await new Promise(r => setTimeout(r, 600));
  await visible();
  for (const type of ['pointerdown', 'keydown', 'input', 'wheel', 'touchmove']) document.removeEventListener(type, early, true);
  if (signal?.aborted || busy || offered(key) || !offersAllowed()) return;
  markOffered(key);
  const { showOffer } = await import('./offer.js');
  await showOffer({ guide, name: nameOf(app, page), start, signal });
}

/** Keep one corner guide per tutorial, from the first invitation through subsequent replays.
 * @param {{app: string, page?: string, start: (entrance?: import('./offer-entrance.js').Entrance) => unknown,
 * allowed?: () => boolean}} options */
export function cornerGuide({ app, page, start, allowed = offersAllowed }) {
  let active = false;
  /** @type {AbortController | null} */
  let visit = null;
  async function sync(first = false) {
    if (active || !allowed()) {
      visit?.abort();
      visit = null;
      return;
    }
    if (visit) return;
    visit = new AbortController();
    const { signal } = visit;
    if (first) await offerTutorial({ app, page, start, signal });
    if (signal.aborted) return;
    const { showOffer } = await import('./offer.js');
    await showOffer({ guide: guideFor(app), name: nameOf(app, page), start, signal, quiet: true });
  }
  tutorialChanges.addEventListener('change', () => { void sync(); });
  return {
    firstVisit: () => sync(true),
    setActive(/** @type {boolean} */ on) {
      active = on;
      if (on) markOffered(page ? `${app}/${page}` : app);
      void sync();
    },
  };
}

/**
 * Sets up an app's tutorial: the offer, `data-tutorial-start` buttons, `?tutorial`, and `window.vetrTutorial`.
 * @param {{app: string, page?: string, steps: TutorialStep[], guided?: boolean}} options app: its key in shared/site-map.js.
 *   Guided tours highlight actions and require completing each task before Next.
 */
export function tutorial({ app, page, steps, guided = false }) {
  const guide = guideFor(app);
  steps.forEach(check);
  /** @type {Promise<any> | null} */
  let runner = null;
  const load = () => (runner ??= import('./runner.js').then((m) => m.createTutorial({ guide, name: nameOf(app, page), steps, guided, onActive: edge.setActive })));
  /** @param {number} [at] @param {import('./offer-entrance.js').Entrance} [entrance] */
  const start = async (at = 0, entrance = undefined) => (await load()).start(at, entrance);
  const edge = cornerGuide({ app, page, start: entrance => start(0, entrance) });
  document.addEventListener('click', (e) => {
    if (/** @type {HTMLElement} */ (e.target).closest?.('[data-tutorial-start]')) start();
  });
  /** @type {any} */ (window).vetrTutorial = {
    start, guide,
    stop: async () => (await runner)?.stop(),
    go: async (/** @type {number} */ i) => (await load()).go(i),
    state: async () => (await runner)?.state() ?? { active: false },
    geometry: async () => (await runner)?.geometry(),
  };
  if (new URLSearchParams(location.search).has('tutorial')) {
    markOffered(page ? `${app}/${page}` : app);
    start();
  } else void edge.firstVisit();
}

/** @param {TutorialStep} step @param {number} i */
function check(step, i) {
  const where = `Tutorial step ${i + 1}`;
  if (typeof step.text !== 'string' || !step.text) throw new TypeError(`${where} needs its text`);
  if (step.reveal && !(Array.isArray(step.reveal) && step.reveal.every((r) => typeof r === 'string'))) throw new TypeError(`${where}: reveal must be a list of selectors`);
  const d = step.done;
  if (!d) return;
  if (d.on && !['click', 'input', 'change'].includes(d.on)) throw new TypeError(`${where}: done.on must be click, input or change`);
  if (!d.on && !d.when) throw new TypeError(`${where}: done needs on or when`);
  if (d.watch && !d.when) throw new TypeError(`${where}: done.watch needs when`);
  if (d.on && !d.at && !step.target) throw new TypeError(`${where}: done.on needs at, or a target`);
}
