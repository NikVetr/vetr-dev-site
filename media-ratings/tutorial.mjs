// Use the same invitation, draggable panel and guide as the demo tours. All answers
// go through the app's ordinary controls. Resetting a step never edits a rating.
import { cornerGuide, guideFor } from '../shared/tutorial/tutorial.js';

const app = 'media-ratings';
const guide = guideFor(app);
const edge = cornerGuide({ app, start: entrance => start(0, entrance) });
let tour, loading, initialized = false;

async function start(at = 0, entrance = undefined) {
  tour = await (loading ??= createTour());
  tour.start(at, entrance);
}

// Large catalogs only mount the scales near the visible part of the shelf.
let mountChoices;
export function catalogReady(mountShelfChoices) {
  mountChoices = mountShelfChoices;
  if (initialized) {
    if (tour?.state().active) tour.go(0);
    return;
  }
  initialized = true;
  /** @type {any} */ (window).vetrTutorial = {
    guide, start, stop: () => tour?.stop(), go: i => { if (tour?.state().active) tour.go(i); },
    state: () => tour?.state() ?? { active: false }, geometry: () => tour?.geometry(),
  };
  if (new URLSearchParams(location.search).has('tutorial')) void start();
  else void edge.firstVisit();
}

async function createTour() {
  const [{ createTourGuide }, { arrangeBeside, box, meets, obstacles, panelContents, peekSpot }, { stylesheets }] =
    await Promise.all([import('../shared/tour-guide/tour-guide.js'), import('../shared/tutorial/placement.js'), import('../shared/tutorial/styles.js')]);
  await stylesheets();
  const q = selector => /** @type {HTMLElement} */ (document.querySelector(selector));
  const search = /** @type {HTMLInputElement} */ (q('#search'));
  const first = () => q('#library .entry:not([hidden])');
  const rated = () => q('#rated-list .entry');
  const pending = () => q('#apply:enabled');
  const forecast = '[data-key="expected"] .rank';
  const layer = document.createElement('div');
  layer.className = 'tutorial-layer';
  layer.hidden = true;
  layer.innerHTML = '<div class="tour-unit"><div class="tutorial-panel"></div></div>';
  document.body.append(layer);
  const panel = /** @type {HTMLElement} */ (layer.querySelector('.tutorial-panel'));
  panel.dataset.guide = guide;
  const area = () => ({ left: 0, top: 0, width: document.documentElement.clientWidth, height: innerHeight });
  const actor = createTourGuide(/** @type {HTMLElement} */ (layer.firstElementChild), {
    guide, panel, area, onNext: next, onBack: () => go(index - 1), onEnd: stop, onReplay: () => begin(),
    onGuideReady: () => place(true), onMoved: () => place(),
  });
  panel.setAttribute('aria-label', 'Rating Prediction tutorial');
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'Reset step';
  reset.title = 'Show this step again and keep your ratings';
  reset.className = 'tour-step-reset';
  actor.head.append(reset);
  let index = -1, ready = false, picked = false, query = '';
  let target, context, outlined, home, previousFocus;
  const loosen = { target: q('#facet'), text: 'No matches here. Open <b>Filters</b>, choose <b>Reset</b>, then <b>Apply</b> to see more entries.' };

  function find() {
    const match = first();
    if (!match && !search.value.trim()) return loosen;
    return {
      target: search, context: match?.querySelector('.entry-head'),
      text: 'In <b>Your ratings</b>, type a few letters to find something you know.',
      hint: !match ? 'No matches. Try a shorter search or check Filters.' : '',
      success: match && search.value.trim() ? 'Found a match. Keep typing or choose Next.' : '',
    };
  }

  function rate() {
    const row = first();
    if (!row) return find();
    mountChoices(row);
    const scale = row.querySelector('.choices');
    const half = scale.querySelector('.star:not(.whole-star)');
    const done = q('#library .entry:not([hidden]) input:checked');
    return {
      target: scale, context: row,
      text: 'Rate any match. ' + (half ? 'The left half of a star gives half a point. ' : '') +
        'You can change it later in <b>Already rated</b>.',
      success: done ? 'Your rating is on the shelf.' : '',
    };
  }

  function learn() {
    if (!rated()) return rate();
    if (pending()) return { target: pending(), text: 'Auto-update is off. Choose <b>Update predictions</b> to include your edits in the rankings.' };
    const info = q('[data-panel="information"]:has(.rank) .board-head');
    return info
      ? { target: info, context: info.closest('.board'), ready: true, text: '<b>Most informative to rate</b> suggests what to rate next. More bits mean the model expects to learn more about your taste. Skip unfamiliar entries.' }
      : { target: q('#rated-count'), ready: true, text: 'Your ratings now count toward the predictions. You can edit them in <b>Already rated</b>.' };
  }

  function choose() {
    if (!rated() || pending()) return learn();
    const toggle = q('#scatter-toggle[aria-pressed="true"]');
    if (toggle) return { target: toggle, text: 'Choose <b>Scatterplot</b> again to return to the ranked lists.' };
    const row = q(forecast);
    if (!row) {
      if (!q('#library .entry:not(:has(input:checked))'))
        return { target: q('#rated-list .entry-title'), text: 'You’ve rated everything. Select a title in <b>Already rated</b> to see its forecast from your other ratings.', success: picked && 'The forecast leaves out this answer.' };
      return loosen;
    }
    return {
      target: row, context: row.closest('.board').querySelector('.board-head'),
      text: 'Select the highlighted <b>title</b> to inspect a recommendation. The number on the left is its rank. The value on the right is your predicted score.',
      success: picked && 'Your pick is ready to inspect.',
    };
  }

  function compare() {
    const summary = q('#detail:not([hidden]) #distribution summary');
    if (!summary) return choose();
    const details = summary.closest('details');
    return {
      target: summary, context: details.open ? details : q('#distribution .chart'),
      text: details.open ? '' : 'Open <b>View probabilities</b> to see how likely each rating is.',
      success: details.open && 'Which rating is most likely for you? Compare it with the catalog forecast.',
    };
  }

  function save() {
    return { target: q('#exchange[open] #save-ratings') || q('#exchange summary'), ready: true, text: 'To keep your ratings, open <b>Import / export</b> and choose <b>Export supplied ratings</b>. Import that CSV in the same catalog next time.' };
  }
  const steps = [find, rate, learn, choose, compare, save];

  function render(navigate = false) {
    if (index < 0) return;
    const step = steps[index]();
    ready = !!(step.ready || step.success);
    const last = index === steps.length - 1;
    reset.hidden = last;
    const html = (step.text ? `<p>${step.text}</p>` : '') +
      (step.hint ? `<p>${step.hint}</p>` : '') +
      (step.success ? `<p class="tutorial-done">✓ ${step.success}</p>` : '');
    if (navigate || actor.body.innerHTML !== html) {
      actor.body.innerHTML = html;
      actor.update({ index, total: steps.length, ready, canAdvance: ready });
    }
    const changed = target !== step.target;
    const opened = steps[index] === compare && step.success && context !== step.context;
    target = step.target;
    context = step.context;
    const action = step.success ? q('[data-tour="next"]') : target;
    if (action !== outlined) {
      outlined?.removeAttribute('data-tour-target');
      action.setAttribute('data-tour-target', '');
      outlined = action;
    }
    if (navigate || opened || (changed && !step.success)) {
      const subject = opened ? context : target;
      const block = opened && innerHeight < 700 ? 'start' : subject.closest('.analysis') || last ? 'center' : 'nearest';
      subject.scrollIntoView({ block, inline: 'nearest', behavior: 'instant' });
    }
    place(navigate || changed || opened);
  }

  // Measure only visible shelf rows and treat the dense rankings as solid
  // obstacles. Measuring every rating control would slow down large catalogs.
  function place(navigate = false) {
    if (index < 0 || !target) return;
    const { width, height } = area();
    const bounds = box(0, 0, width, height);
    const blocked = [];
    function measure(el) {
      const { text, controls } = obstacles({ root: el });
      blocked.push(...text, ...controls);
    }
    for (const el of document.querySelectorAll('body > header, .library-tools, #shelves > *, .apply, #exchange, .analysis > :not(#boards), .board > *')) {
      const rect = el.getBoundingClientRect();
      if (!meets(rect, bounds)) continue;
      if (el.matches('.ranks')) blocked.push(rect);
      else if (el.matches('ul')) {
        for (const row of el.querySelectorAll(':scope > :not([hidden])')) {
          const r = row.getBoundingClientRect();
          if (r.top >= rect.bottom) break;
          if (meets(rect, r)) measure(row);
        }
      } else measure(el);
    }
    const chart = q('#distribution .chart');
    if (chart) blocked.push(chart.getBoundingClientRect());
    const rect = target.getBoundingClientRect();
    const w = panel.offsetWidth, h = panel.offsetHeight;
    const inside = panelContents(panel);
    const reveal = context ? [context.getBoundingClientRect()] : [];
    const options = { geometry: actor.geometry, blocked, inside, bounds, target: rect, reveal };
    if (!home || navigate) {
      home = arrangeBeside({ ...options, w, h }).panel;
      // Keep the action accessible even when the surrounding chart or list
      // cannot fit alongside the panel on a small phone.
      if (meets(home, rect) && reveal.length) home = arrangeBeside({ ...options, reveal: [], w, h }).panel;
    } else {
      const above = home.bottom <= rect.top && home.top + h > rect.top - 8;
      const top = Math.min(above ? rect.top - h - 8 : home.top, height - h - 8);
      home = box(home.left, Math.max(8, top), w, h);
    }
    const actual = panel.getBoundingClientRect();
    const dest = actor.pinned ? actual : home;
    let aim = outlined.getBoundingClientRect();
    if (panel.contains(outlined)) {
      aim = new DOMRect(dest.left + aim.left - actual.left, dest.top + aim.top - actual.top, aim.width, aim.height);
      reveal.push(rect);
    }
    const spot = actor.geometry && peekSpot({ ...options, panel: dest, target: aim, prefer: navigate ? null : actor.spot });
    actor.moveTo(home.left, home.top, { spot, target: aim });
  }

  function setSearch(value) {
    search.value = value;
    search.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function go(i) {
    // Inspecting a recommendation can clear the search to reveal its shelf row.
    if (steps[index] === rate && i > index) query = search.value;
    if (steps[i] === rate && i < index && !search.value) setSearch(query);
    index = Math.max(0, Math.min(steps.length - 1, i));
    if (steps[index] === find) query = '';
    if (steps[index] === learn) picked = false;
    render(true);
    if (panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
  }
  function next() {
    if (ready && index < steps.length - 1) go(index + 1);
  }
  reset.onclick = () => {
    if (target === search) setSearch('');
    if (steps[index] === choose) picked = false;
    if (steps[index] === compare) q('#distribution details')?.removeAttribute('open');
    go(index);
  };

  let frame = 0, settling = 0;
  const refresh = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); });
  };
  function action(event) {
    if (layer.contains(event.target)) return;
    if (steps[index] === choose && event.type === 'click' && event.target.closest(forecast + ', #rated-list .entry-title')) picked = true;
    refresh();
  }
  function scroll() {
    clearTimeout(settling);
    settling = window.setTimeout(() => place(), 140);
  }
  function resize() { place(true); }
  const observer = new MutationObserver(refresh);
  function begin(at = 0, entrance = undefined) {
    if (index < 0) previousFocus = document.activeElement;
    picked = false;
    edge.setActive(true);
    layer.hidden = false;
    actor.show(entrance, true);
    for (const type of ['click', 'change', 'input']) document.addEventListener(type, action, true);
    addEventListener('scroll', scroll, true);
    addEventListener('resize', resize);
    for (const selector of ['#boards', '#distribution']) observer.observe(q(selector), { childList: true });
    go(at);
    panel.focus({ preventScroll: true });
  }
  async function stop() {
    if (index < 0) return;
    index = -1;
    outlined?.removeAttribute('data-tour-target');
    outlined = target = context = home = null;
    for (const type of ['click', 'change', 'input']) document.removeEventListener(type, action, true);
    removeEventListener('scroll', scroll, true);
    removeEventListener('resize', resize);
    observer.disconnect();
    clearTimeout(settling);
    await actor.hide();
    if (index >= 0) return;
    layer.hidden = true;
    edge.setActive(false);
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  }
  panel.addEventListener('keydown', event => {
    if (event.key === 'ArrowRight') next();
    else if (event.key === 'ArrowLeft') go(index - 1);
    else if (event.key === 'Escape') void stop();
    else return;
    event.preventDefault();
  });
  return {
    start: begin, go, stop,
    state: () => ({ active: index >= 0, step: index, total: steps.length, done: ready, pinned: actor.pinned, peek: actor.spot?.edge ?? null }),
    geometry: () => ({ guide: actor.guideBoxes(), panel: panel.getBoundingClientRect().toJSON(), target: target?.getBoundingClientRect().toJSON(), reveal: [] }),
  };
}
