// The guided tour: Monte, the black-and-white cat from the wallpaper photo and the guide of the site's Academic tools,
// leaps to the next thing to try with its panel beside it (one unit, shared/tour-guide/), points at it from the
// panel's edge, says what it does and acknowledges it when the visitor does it. The panel keeps clear of the target and
// Monte covers no text or control (shared/tutorial/placement.js); where it has no room, the panel goes alone. The leap shows where to look; with reduced motion the unit is
// placed at once. The visitor can drag it aside, or move it with the arrow keys on the panel's grip. Keys: ← → step,
// Esc ends (when no menu is open), T starts or ends it. Monte is drawn by the site's guide rig (shared/guide-rig/).
import { createTourGuide, poseFor } from '../../shared/tour-guide/tour-guide.js';
import { arrangeBeside, box, obstacles, panelContents } from '../../shared/tutorial/placement.js';

/** @param {{stage: HTMLElement, screen: HTMLElement, ui: any, sim: any, on: (fn: (kind: string, detail: any) => void) => () => void, openMenu: Function, closeMenus: Function}} deps */
export function createTour({ stage, screen, ui, sim, on, openMenu, closeMenus }) {
  const root = /** @type {HTMLElement} */ (document.getElementById('tour'));
  const q = (selector) => /** @type {HTMLElement|null} */ (screen.querySelector(selector));
  const key = (name) => sim.state.rows.find((r) => r.name === name)?.key;
  const shortcut = (name) => q(`[data-act="shortcut"][data-key="${CSS.escape(key(name) ?? '')}"]`);
  const winOf = (name) => sim.byKey(key(name))?.window;

  /** Each step: where Monte goes, what it says, what counts as having tried it, and what it says then. */
  const steps = [
    { target: () => q('.tracker-bar-chats'), text: 'This is a pretend Ubuntu desktop with Agent Bar in its top bar. <b>✳ 3 / 5</b> means three of the five open Claude chats need review; ⌘ is Codex. Click the counts to open the dropdown.',
      done: (k, d) => k === 'open' && d.view === 'conversations', already: () => ui.open === 'menu' && ui.view === 'conversations',
      cheer: 'That is every open chat, by project and window.' },
    { target: () => shortcut('tune') || q('.tracker-quick [data-act="shortcut"]'), text: 'These review buttons are chats that need you, one button per project, the longest waiting first. Click <b>✳ sampler-study</b>.',
      done: (k, d) => k === 'focused' && d.mode === 'focus', cheer: 'Its window came forward, maximized, with that exact chat showing, even though three chats share that window.' },
    { target: () => q('.tracker-bar-chats'), text: 'Now open the dropdown and click that same chat’s row again (it says “click to return”). Its window goes back where it was.',
      done: (k) => k === 'returned', cheer: 'Back where it was. One click there, one click back.' },
    { target: () => q('.tracker-quick-group') || q('.tracker-quick'), text: 'Several chats in one project share a button: its name opens the longest-waiting one, and each <b>numbered bubble</b> opens one chat. Try a bubble.',
      done: (k, d) => k === 'focused' && d.mode === 'focus', cheer: 'Each bubble is one chat in that project.' },
    { target: () => q('.window.front .chat-suggest .suggest') || q('.window.front .chat-input, .window.front .term-prompt'), text: 'Answer the chat: pick a suggestion (or type and press Enter). Its turn starts, ● in the top bar counts it, and it comes back for review when it is done.',
      done: (k) => k === 'prompt', cheer: 'Working now. Opening a chat from Agent Bar, or writing to it, clears its review.' },
    { target: () => q('[data-part="queues"]'), text: 'Each part of the top bar opens its own tab. Click <b>Q 0 / 3</b>, the finished job queues, for Queues, then look through the other tabs.',
      done: (k, d) => k === 'open' && d.view === 'queues', cheer: 'Queues and Cluster follow the optional ROTA job scheduler.' },
    { target: () => q('.tracker-popup [data-view="history"]') || q('.tracker-bar-chats'), before: () => { if (ui.open !== 'menu') openMenu('queues'); },
      text: 'In <b>History</b>, search for words you or an agent wrote. Open History and type <b>warmup step</b> in the search box.',
      done: (k, d) => k === 'search' && d.view === 'history' && /\S+\s+\S+/.test(d.query), cheer: 'Every word has to start a word in the same message.' },
    { target: () => q('.tracker-popup [data-act="context"]'), text: 'Click <b>Show context</b> to read the conversation around a match.',
      done: (k) => k === 'context', already: () => !!q('.tracker-popup .tracker-context'), cheer: '' },
    { target: () => q('.tracker-popup [data-act="hit"][data-step="1"]'), text: 'Use <b>›</b> to step to the next match, newest message first.',
      done: (k) => k === 'hit', cheer: 'That is how you find which chat it was in.' },
    { target: () => q(`[data-win="${CSS.escape(winOf('retry') ?? '')}"] .suggest.send`) || shortcut('retry') || q(`[data-win="${CSS.escape(winOf('retry') ?? '')}"]`),
      before: () => { if (ui.open) closeMenus({ restore: false }); const w = winOf('retry'); if (w) sim.focusWindow(w); },
      text: 'Chats can message each other. This Codex chat in a terminal waits for approval: click <b>Allow</b>. It will run <code>agent-bar send</code> to the QC chat in the other terminal.',
      done: (k, d) => k === 'prompt' && d.key === key('retry'), cheer: 'Watch its terminal: it sends the note, and ✉ in the top bar counts chats whose mail waits for you.' },
    { target: () => q(`[data-win="${CSS.escape(winOf('qc') ?? '')}"] .suggest`) || q(`[data-win="${CSS.escape(winOf('qc') ?? '')}"]`),
      before: () => { const w = winOf('qc'); if (w) sim.focusWindow(w); },
      text: 'The QC chat sees the note at its next turn. Start one: pick its suggestion. (Waking idle chats instead is an opt-in setting.)',
      done: (k, d) => k === 'prompt' && d.key === key('qc'), cheer: 'At turn start the hook told it about the unread note, and it read it with agent-bar inbox.' },
    { target: () => q('[data-part="quota"]'), text: 'That is the tour. Quota (here) shows limits and estimated costs at API prices; Tickets keeps work for later. Everything here is made up and runs in your browser. Agent Bar itself runs on GNOME 42 under X11, as in Ubuntu 22.04.',
      done: () => false, last: true },
  ];

  let index = -1, cheered = false;
  const changes = new Set();
  root.innerHTML = '<div class="tour-ring" hidden></div><div class="tour-unit"><div class="tour-guide" role="img" aria-label="Monte, the tour guide"></div><div class="tour-bubble"></div></div>';
  const ring = /** @type {HTMLElement} */ (root.querySelector('.tour-ring'));
  const cat = /** @type {HTMLElement} */ (root.querySelector('.tour-guide'));
  const guide = createTourGuide(/** @type {HTMLElement} */ (root.querySelector('.tour-unit')), {
    character: cat, guide: 'monte', panel: /** @type {HTMLElement} */ (root.querySelector('.tour-bubble')),
    area: () => { const s = stage.getBoundingClientRect(); return { left: 0, top: 0, width: s.width, height: s.height }; },
    sides: ['below', 'above', 'right', 'left'],
    onBack: () => go(index - 1), onNext: () => go(index + 1), onEnd: () => stop(), onReplay: () => go(0),
  });
  /** What Monte does between leaps: waves at the start and end, points while a step waits, acknowledges a step done. */
  const restPose = () => poseFor({ done: cheered, first: index === 0, last: !!steps[index].last, task: !steps[index].last });

  function show() {
    if (index < 0) return;
    const step = steps[index];
    const target = step.target();
    root.hidden = false;
    guide.update({ index, total: steps.length, ready: cheered });
    guide.body.innerHTML = `<p>${step.text}</p>${cheered && step.cheer ? `<p class="tour-done">✓ ${step.cheer}</p>` : ''}`;
    guide.show();
    guide.pose(restPose());
    place(target);
  }
  /** Monte leaps to the target with the panel beside it (or, with reduced motion, appears there); the ring marks it. */
  let last = /** @type {{panel: import('../../shared/tutorial/placement.js').Box, perch: {x: number, y: number} | null} | null} */ (null);
  function place(target, glide = true) {
    const s = stage.getBoundingClientRect();
    const r = target?.getBoundingClientRect();
    const has = !!(r && r.width);
    ring.hidden = !has;
    if (has) Object.assign(ring.style, { left: `${r.left - s.left - 4}px`, top: `${r.top - s.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
    const panel = guide.panel, size = cat.offsetWidth || 72;
    const bounds = box(Math.max(0, s.left), Math.max(0, s.top), Math.min(innerWidth, s.right) - Math.max(0, s.left), Math.min(innerHeight, s.bottom) - Math.max(0, s.top));
    const { text, controls } = obstacles({ exclude: [root] });
    const arranged = last = arrangeBeside({ target: has ? r : null, w: panel.offsetWidth, h: panel.offsetHeight, size, blocked: [...text, ...controls],
      inside: panelContents(panel), bounds, prefer: last?.perch, previous: last });
    const p = arranged.panel, at = arranged.perch ?? { x: panel.offsetWidth - size - 10, y: 22 - size };
    const local = has ? new DOMRect(r.left - s.left, r.top - s.top, r.width, r.height) : null;
    guide.moveTo(p.left + at.x - s.left, p.top + at.y - s.top, { panelAt: { x: p.left - s.left, y: p.top - s.top }, alone: !arranged.perch, avoid: local, glide });
  }
  /** For tests: Monte's box (if shown), the panel and the step's target, on screen now. */
  function geometry() {
    const target = index >= 0 ? steps[index].target() : null;
    return { guide: cat.style.visibility === 'hidden' ? null : cat.getBoundingClientRect().toJSON(), panel: guide.panel.getBoundingClientRect().toJSON(),
      target: target?.getBoundingClientRect().toJSON() ?? null, reveal: [] };
  }

  function go(next) {
    index = Math.max(0, Math.min(steps.length - 1, next));
    cheered = false;
    steps[index].before?.();
    // A step the visitor has already done counts as done.
    if (steps[index].already?.()) {
      cheered = true;
      const step = steps[index];
      setTimeout(() => { if (steps[index] === step && cheered) go(index + 1); }, step.cheer ? 2600 : 500);
    }
    // The step's target may appear only after the page has drawn what `before` changed.
    requestAnimationFrame(() => requestAnimationFrame(show));
    for (const fn of changes) fn(true);
    clearInterval(follow);
    follow = window.setInterval(() => { if (index >= 0 && !document.hidden) place(steps[index].target()); }, 500);
  }
  function start() { go(0); }
  function stop() {
    index = -1;
    ring.hidden = true;
    clearInterval(follow);
    for (const fn of changes) fn(false);
    guide.hide().then(() => { if (index < 0) root.hidden = true; });
  }

  on((kind, detail) => {
    if (index < 0) return;
    const step = steps[index];
    if (!cheered && step.done(kind, detail)) {
      cheered = true;
      show();
      // Then on to the next thing to try, after a moment to read the remark.
      setTimeout(() => { if (steps[index] === step && cheered) go(index + 1); }, step.cheer ? 2600 : 500);
    } else if (!cheered && ['open', 'close', 'focused', 'returned'].includes(kind)) requestAnimationFrame(() => place(step.target()));
  });
  // Targets move as the desktop changes: keep Monte and the ring on them, twice a second while the tour runs.
  let follow = 0;
  addEventListener('resize', () => { if (index >= 0) place(steps[index].target(), false); });
  document.addEventListener('keydown', (event) => {
    if (index < 0 || /** @type {HTMLElement} */ (event.target).closest('input, textarea')) return;
    if (event.key === 'ArrowRight' && !ui.open) go(index + 1);
    else if (event.key === 'ArrowLeft' && !ui.open) go(index - 1);
    else if (event.key === 'Escape' && !ui.open) stop();
  });

  return {
    start, stop, go, next: () => go(index + 1), active: () => index >= 0,
    state: () => ({ active: index >= 0, step: index, tried: cheered, pose: guide.currentPose, pinned: guide.pinned, side: guide.side }),
    geometry,
    onChange: (fn) => changes.add(fn),
  };
}
