// The guided tour: Monte, the black-and-white cat from the wallpaper photo and the guide of the site's Academic tools,
// peeks from behind the tour panel (one unit, shared/tour-guide/), which glides beside the next thing to try, says what
// it does and notices when the visitor does it. Monte peeks from the panel's edge facing that thing and looks at it;
// the panel keeps clear of it, and Monte covers no text or control (shared/tutorial/placement.js), staying out of
// sight where no edge has room. With motion off the panel is placed at once. The visitor can drag it aside, or move it
// with the arrow keys on the panel's grip. Keys: ← → step, Esc ends (when no menu is open), T starts or ends it.
import { createTourGuide } from '../../shared/tour-guide/tour-guide.js';
import { arrangeBeside, box, meets, obstacles, panelContents, peekSpot } from '../../shared/tutorial/placement.js';

/** @param {{stage: HTMLElement, screen: HTMLElement, ui: any, sim: any, on: (fn: (kind: string, detail: any) => void) => () => void, openMenu: Function, closeMenus: Function, resetDemo: Function, restoreHistory: Function}} deps */
export function createTour({ stage, screen, ui, sim, on, openMenu, closeMenus, resetDemo, restoreHistory }) {
  const root = /** @type {HTMLElement} */ (document.getElementById('tour'));
  const q = (selector) => /** @type {HTMLElement|null} */ (screen.querySelector(selector));
  const key = (name) => sim.state.rows.find((r) => r.name === name)?.key;
  const visible = el => el?.getBoundingClientRect().width ? el : null;
  const shortcut = name => {
    const selector = `[data-act="shortcut"][data-key="${CSS.escape(key(name) ?? '')}"]`;
    return q(`[data-menu="more"] ${selector}`) || visible(q(selector))
      || (ui.quickHidden.some(row => row.key === key(name)) && q('.tracker-quick-more')) || null;
  };
  const inChats = () => ui.open === 'menu' && ui.view === 'conversations' && !ui.page;
  const winOf = (name) => sim.byKey(key(name))?.window;

  let answerKey, retryNote;
  const focusChat = name => sim.activate({ key: key(name), window: winOf(name) }, 'focus');
  const closeMenu = () => { if (ui.open) closeMenus({ restore: false }); };

  /** Each step: where Monte goes, what it says, what counts as having tried it, and what it says then. */
  const steps = [
    { target: () => q('.tracker-bar-chats'), text: 'Click the highlighted <b>chat counts</b>. Each pair shows how many chats need review out of all open chats for that agent (✳ Claude, ⌘ Codex).',
      done: (k, d) => k === 'open' && d.view === 'conversations', already: () => ui.open === 'menu' && ui.view === 'conversations',
      cheer: 'That is every open chat, by project and window.' },
    { target: () => shortcut('tune'), before: closeMenu, text: 'These review buttons are chats that need you, one button per project, the longest waiting first. Click <b>✳ sampler-study</b>.',
      done: (k, d) => k === 'focused' && d.key === key('tune'), cheer: 'Its window came forward, maximized, with that exact chat showing, even though three chats share that window.' },
    { target: () => inChats() ? q(`[data-can-return][data-key="${CSS.escape(key('tune'))}"] .tracker-title`) || q('[data-section="chats:sampler-study"][aria-expanded="false"]') : q('.tracker-bar-chats'),
      text: 'Open the chat counts, then click the <b>Tune the step-size adaptation</b> row under <b>sampler-study</b> to return its window.',
      setup: () => focusChat('tune'), done: (k, d) => k === 'returned' && d.key === key('tune'), cheer: 'Back where it was. One click there, one click back.' },
    { target: () => [...screen.querySelectorAll('.tracker-quick-bubble')].find(visible), text: 'Several chats in one project share a button: its name opens the longest-waiting one, and each <b>numbered bubble</b> opens one chat. Try a bubble.',
      done: (k, d) => k === 'focused' && d.numbered, onDone: d => { answerKey = d.key; }, cheer: 'Each bubble is one chat in that project.' },
    { target: () => q(`.window.front .suggest[data-key="${CSS.escape(answerKey)}"]`) || q(`.window.front [data-draft="${CSS.escape(answerKey)}"]:not(:disabled)`), text: 'Answer the chat: pick a suggestion (or type and press Enter). Its turn starts, ● in the top bar counts it, and it comes back for review when it is done.',
      setup: () => {
        const row = sim.byKey(answerKey);
        // A ticket can create a chat outside the opening fixture.
        const name = row && row.state !== 'working' ? row.name : 'fig3';
        focusChat(name);
        answerKey = key(name);
      },
      done: (k, d) => k === 'prompt' && d.key === answerKey, cheer: 'Working now. Opening a chat from Agent Bar, or writing to it, clears its review.' },
    { target: () => q('[data-part="queues"]'), text: 'Click the highlighted <b>Q</b> in the top bar to open <b>Queues</b>. The first number counts finished job queues. The second counts all tracked queues.',
      done: (k, d) => k === 'open' && d.view === 'queues', cheer: 'Queues and Cluster follow the optional ROTA job scheduler.' },
    { target: () => (ui.view === 'history' && q('.tracker-search')) || q('.tracker-popup [data-view="history"]') || q('.tracker-bar-chats'), before: () => { if (ui.open !== 'menu') openMenu('queues'); },
      text: 'Which chat mentioned warmup? Open <b>History</b> and type <b>warmup step</b> in the search box to find the conversation.',
      done: (k, d) => k === 'search' && d.view === 'history' && d.query.trim().toLowerCase().split(/\s+/).sort().join(' ') === 'step warmup', cheer: 'Every word has to start a word in the same message.' },
    { target: () => q('.tracker-popup [data-act="context"]'), text: 'Click <b>Show context</b> to read the conversation around a match.',
      setup: () => restoreHistory(false), done: (k) => k === 'context', already: () => !!q('.tracker-popup .tracker-context'), cheer: '' },
    { target: () => q('.tracker-popup [data-act="hit"][data-step="1"]:not(:disabled)'), text: 'Use <b>›</b> to move to the next highlighted word. It can be in the same message.',
      setup: () => restoreHistory(true), done: (k, d) => k === 'hit' && d.step === 1, cheer: 'Open takes you to a live chat. Resume reopens a closed chat in VS Code.' },
    { target: () => q(`[data-win="${CSS.escape(winOf('retry') ?? '')}"] .suggest.send`), showLog: true,
      before: () => { if (ui.open) closeMenus({ restore: false }); const w = winOf('retry'); if (w) sim.focusWindow(w); },
      waiting: () => sim.byKey(key('retry'))?.turn?.steps.some(([, kind]) => kind === 'send'),
      text: 'Click <b>Allow</b> to prepare a retry queue. Wait for the terminal chat to send the QC chat a note.',
      done: (k, d) => k === 'sent' && d.sender === key('retry') && d.recipient === key('qc'),
      onDone: d => { retryNote = d; }, cheer: '✉ counts chats with unread mail. QC already had a note, so the count can stay the same.' },
    { showLog: true, target: () => q(`[data-win="${CSS.escape(winOf('qc') ?? '')}"] .suggest`) || q(`[data-draft="${CSS.escape(key('qc'))}"]:not(:disabled)`),
      before: () => { const w = winOf('qc'); if (w) sim.focusWindow(w); },
      setup: () => {
        const retry = sim.byKey(key('retry'));
        sim.prompt(retry.key, 'Allow');
        while (retry.turn) sim.advance(1);
        retryNote = sim.state.messages.filter(m => m.sender === retry.key && m.recipient === key('qc')).at(-1);
      },
      text: 'Pick the suggestion in the QC terminal to start a turn. Watch for <b>agent-bar inbox</b> and wait for the note to appear.',
      waiting: () => sim.byKey(key('qc'))?.turn?.steps.some(([, kind]) => kind === 'read'),
      already: () => retryNote?.readAt != null,
      done: (k, d) => k === 'read' && d.key === key('qc') && d.messages.includes(retryNote),
      cheer: 'QC read the note. The retry queue still needs to be submitted.' },
    { target: () => q('[data-part="quota"]'), text: 'After the tour, click the percentages beside the chat counts to explore <b>Quota</b> and estimated costs. <b>Tickets</b> keeps work for later. This simulated desktop runs in your browser.',
      done: () => false, last: true },
  ];

  let index = -1;
  const completed = new Set();
  let visit = 0;
  const changes = new Set();
  root.innerHTML = '<div class="tour-unit"><div class="tour-bubble"></div></div>';
  let outlined = null;
  function outline(el) {
    if (outlined === el) return;
    outlined?.removeAttribute('data-tour-target');
    el?.setAttribute('data-tour-target', '');
    outlined = el;
  }
  const replace = () => { if (index >= 0) place(); };
  const guide = createTourGuide(/** @type {HTMLElement} */ (root.querySelector('.tour-unit')), {
    guide: 'monte', panel: /** @type {HTMLElement} */ (root.querySelector('.tour-bubble')),
    area: () => { const s = stage.getBoundingClientRect(); return { left: 0, top: 0, width: s.width, height: s.height }; },
    onBack: () => go(index - 1), onNext: next, onEnd: () => stop(), onReplay: () => { sim = resetDemo(); start(); },
    onGuideReady: replace, onMoved: replace,
  });

  const resetButton = document.createElement('button');
  resetButton.type = 'button';
  resetButton.textContent = 'Reset step';
  resetButton.title = 'Restore the simulated desktop for this step and try the action again';
  resetButton.className = 'tour-step-reset';
  guide.head.append(resetButton);
  resetButton.addEventListener('click', reset);

  function reset() {
    if (index < 0) return;
    sim = resetDemo();
    for (const step of completed) if (step >= index) completed.delete(step);
    steps[index].setup?.();
    go(index);
  }

  function next() {
    if (completed.has(index) && index < steps.length - 1) go(index + 1);
  }

  function show(afterRender = false) {
    if (index < 0) return;
    const step = steps[index];
    root.hidden = false;
    const cheered = completed.has(index);
    guide.update({ index, total: steps.length, ready: cheered, canAdvance: cheered });
    resetButton.hidden = !!step.last;
    guide.show();
    if (afterRender) {
      refreshAction();
      requestAnimationFrame(() => { if (steps[index] === step) place(true); });
    } else place();
  }

  function refreshAction() {
    const step = steps[index];
    if (!step) return null;
    const target = visible(step.target());
    let text = step.text;
    if (!completed.has(index) && !step.last) {
      if (target?.matches('[data-can-return] .tracker-title')) text = 'Under <b>sampler-study</b>, click the outlined <b>Tune the step-size adaptation</b> title. This returns its window to where it was.';
      else if (target?.matches('[data-section="chats:sampler-study"]')) text = 'Expand <b>sampler-study</b> to find the chat to return.';
      else if (target?.matches('.tracker-quick-more')) text = 'Open <b>+ more</b> to find the sampler-study chat.';
      else if (!target && !step.waiting?.()) text += ' Choose <b>Reset step</b> to restore the missing control.';
    }
    const cheer = completed.has(index) && step.cheer;
    const html = (cheer && step.showLog ? '' : `<p>${text}</p>`) + (cheer ? `<p class="tour-done">✓ ${cheer}</p>` : '');
    if (guide.body.innerHTML !== html) guide.body.innerHTML = html;
    const action = step.last ? guide.panel.querySelector('[data-tour="end"]')
      : completed.has(index) ? guide.panel.querySelector('[data-tour="next"]')
      : target || (step.waiting?.() ? null : resetButton);
    outline(action);
    return target;
  }

  // Store the destination in stage coordinates. Tracking a live target changes Monte's aim, not the panel's home.
  /** @type {{ x: number, y: number, height: number } | null} */
  let home = null;
  let previousTargetId = null;
  function place(navigate = false) {
    const step = steps[index];
    if (!step) return;
    const target = refreshAction();
    const targetId = target?.closest('[data-fid]')?.getAttribute('data-fid');
    const reveal = targetId !== previousTargetId;
    previousTargetId = targetId;
    const rect = target?.getBoundingClientRect();
    if (navigate && ui.phone && target?.closest('.window')) {
      // The dropdown can be taller than the desktop it replaces. Scroll the page,
      // not the fixed-height simulated desktop, and leave space below for banners.
      const desk = q('#desktop').getBoundingClientRect();
      window.scrollBy({ top: desk.bottom - innerHeight + 88, behavior: 'instant' });
    } else if ((navigate || reveal) && target && outlined === target && (target.closest('.tracker-scroll')
      || (target.closest('#panel') && (rect.top < 0 || rect.bottom > innerHeight)))) {
      target.scrollIntoView({ block: ui.phone && target.closest('.tracker-scroll') ? 'center' : 'nearest', inline: 'nearest', behavior: 'instant' });
    }
    const s = stage.getBoundingClientRect(), r = target?.getBoundingClientRect();
    const panel = guide.panel, w = panel.offsetWidth, h = panel.offsetHeight;
    const bounds = box(Math.max(0, s.left), Math.max(0, s.top), Math.min(innerWidth, s.right) - Math.max(0, s.left), Math.min(innerHeight, s.bottom) - Math.max(0, s.top));
    const { text, controls } = obstacles({ exclude: [root] });
    const blocked = [...text, ...controls], inside = panelContents(panel);
    const log = step.showLog && q('.window.front .chat-log')?.getBoundingClientRect();
    const keep = log ? [box(log.left, Math.max(log.top, log.bottom - 145), log.width, Math.min(log.height, 145))] : [];
    let p = home && box(home.x + s.left, home.y + s.top, w, h);
    // An explicit sub-action (e.g. opening Chats) can uncover a new control beneath the panel.
    if (!p || navigate || (reveal && r && outlined === target && (meets(p, r) || !meets(p, bounds)))) {
      const arranged = arrangeBeside({ target: r, reveal: keep, w, h, geometry: guide.geometry, blocked, inside, bounds });
      p = arranged.panel;
      home = { x: p.left - s.left, y: p.top - s.top, height: h };
    } else if (p.bottom > bounds.bottom && h !== home.height && bounds.bottom - bounds.top >= h + 16) {
      // Keep the buttons visible when the success message adds a line at the bottom of the screen.
      p = box(p.left, bounds.bottom - h - 8, w, h);
      home.y = p.top - s.top;
    }
    home.height = h;
    const pr = panel.getBoundingClientRect();
    const destination = guide.pinned ? pr : p;
    let aim = outlined?.getBoundingClientRect();
    if (aim && panel.contains(outlined)) {
      // The Next, Done or Reset button will travel with the panel to its destination.
      aim = new DOMRect(destination.left + aim.left - pr.left, destination.top + aim.top - pr.top, aim.width, aim.height);
    }
    const spot = guide.geometry && peekSpot({ geometry: guide.geometry, panel: destination,
      target: aim, reveal: r && outlined !== target ? [...keep, r] : keep, blocked, inside, bounds, prefer: navigate && !guide.pinned ? null : guide.spot });
    guide.moveTo(home.x, home.y, { spot, glide: true, target: aim ? new DOMRect(aim.left - s.left, aim.top - s.top, aim.width, aim.height) : null });
  }
  /** For tests: the visible guide (past the panel's edge and over it), the panel and the step's target, on screen. */
  function geometry() {
    const target = index >= 0 ? steps[index].target() : null;
    return { guide: guide.guideBoxes(), panel: guide.panel.getBoundingClientRect().toJSON(), target: target?.getBoundingClientRect().toJSON() ?? null, reveal: [] };
  }

  function go(next) {
    index = Math.max(0, Math.min(steps.length - 1, next));
    steps[index].before?.();
    if (steps[index].already?.()) completed.add(index);
    show(true);
    for (const fn of changes) fn(true);
    clearInterval(follow);
    follow = window.setInterval(() => { if (index >= 0 && !document.hidden) place(); }, 500);
  }
  function start(entrance = undefined) {
    visit++;
    completed.clear();
    answerKey = key('fig3');
    if (ui.open) closeMenus({ restore: false });
    root.hidden = false;
    guide.show(entrance, true);
    guide.panel.focus({ preventScroll: true });
    go(0);
  }
  function stop() {
    index = -1;
    outline(null);
    home = null;
    clearInterval(follow);
    for (const fn of changes) fn(false);
    const endingVisit = visit;
    guide.hide().then(() => {
      if (endingVisit !== visit || index >= 0) return;
      root.hidden = true;
      for (const fn of changes) fn(false);
    });
  }

  on((kind, detail) => {
    if (index < 0) return;
    const step = steps[index];
    if (step.done(kind, detail)) {
      step.onDone?.(detail);
      if (completed.has(index)) return;
      completed.add(index);
      show();
    } else if (['open', 'close', 'focused', 'returned'].includes(kind)) requestAnimationFrame(() => { if (steps[index] === step) place(); });
  });
  // Targets move as the desktop changes: keep Monte and the ring on them, twice a second while the tour runs.
  let follow = 0;
  addEventListener('resize', () => { if (index >= 0) place(true); });
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || index < 0 || /** @type {HTMLElement} */ (event.target).closest('input, textarea')) return;
    if (event.key === 'ArrowRight' && (!ui.open || root.contains(/** @type {Node} */ (event.target)))) next();
    else if (event.key === 'ArrowLeft' && !ui.open) go(index - 1);
    else if (event.key === 'Escape' && !ui.open) stop();
  });

  return {
    start, stop, go, next, reset, active: () => index >= 0,
    state: () => ({ active: index >= 0, step: index, tried: completed.has(index), peek: guide.spot?.edge ?? null, pinned: guide.pinned }),
    geometry, refreshAction,
    onChange: (fn) => changes.add(fn),
  };
}
