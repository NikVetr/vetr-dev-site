// The guided tour: Monte, the black-and-white cat from the site's footer, peeks from behind the tour panel (one unit,
// shared/tour-guide/), which glides beside the window each step is about, suggests the command, and notices when it is
// done. Monte peeks from the panel's edge facing that window and looks at it; the panel keeps clear of the window
// where the screen allows, and Monte covers no text or control (shared/tutorial/placement.js), staying out of sight
// where no edge has room. With motion off the panel is placed at once. The visitor can drag it aside, move it with the
// arrow keys on the panel's grip, or fold it to its header. The tour can be skipped, replayed and driven from the
// keyboard.
import { ANALYSIS } from '../core/scenario.js';
import { auditCommands, latest, PILOT_SUBMIT, PREPARE, SUBMIT_A, SUBMIT_B, SUBMIT_C, ETA } from './commands.js';
import { lease } from '../core/sim.js';
import { motionEnabled } from '../../shared/motion.js';
import { createTourGuide } from '../../shared/tour-guide/tour-guide.js';
import { arrangeBeside, box, obstacles, panelContents, peekSpot } from '../../shared/tutorial/placement.js';

/** The steps, in the brief's order. `done(e, world)` sees each run and simulation event. */
function steps(app) {
  const w = app.world;
  const batch = (run) => latest(w, run)?.batchDir;
  const ran = (e, re, host = 'storage') => e.type === 'run' && e.host === host && e.result.code === 0 && re.test(e.text);
  const output = (e, re) => e.result.lines.some(l => !l.err && re.test(l.text));
  const effect = (e, type, run, action = undefined) => ran(e, /./) && e.result.effects.find(x =>
    x.type === type && x.action === action && x.queue === latest(w, run)?.id);
  const submitted = (e, run) => !!effect(e, 'submitted', run);
  const controlled = (e, action, run) => !!effect(e, 'control', run, action);
  // The queue occupying worker at the cable pull depends on how fast the learner advances.
  const analysis = () => ['A', 'B', 'C'].map(run => latest(w, run)).filter(Boolean);
  const held = q => !!w.sim.holds.worker[q.id];
  const affected = () => analysis().filter(q => held(q) || q.jobs.some(j => j.host === 'worker' && j.interrupted && !j.confirmed));
  const audit = () => affected().find(held) ?? affected()[0] ?? analysis()[0];
  let missing;
  return [
    { target: '#win-storage-title', reveal: '#win-storage .term-input', title: 'Hello', text: 'Try running jobs on two simulated machines, <b>storage</b> and <b>worker</b>. Select a suggested command to put it in the terminal, then press <b>Enter</b>. Replay keeps your queues. Use <b>Reset</b> for a fresh pool.' },
    { target: '#win-storage .term-input', title: 'Inspect the pool', text: 'Select the command and press <b>Enter</b> in storage. Look for the state and available CPU units.', commands: ['rota pool-status'],
      done: (e) => ran(e, /pool-status/) && output(e, /^state=/m),
      reaction: () => `<code>state=${w.sim.pool.state}</code>. In a fresh pool, storage lends 4 CPU units and worker lends 8. Check <code>live_cpu_units</code> for current capacity.` },
    { target: '#win-monitor-title', reveal: '#dashboard', title: 'The dashboard', text: 'Compare each host’s CPU and MEM in <code>rota monitor</code>. Find your queues under QUEUE PROGRESS.' },
    { target: '#win-storage .term-input', title: 'A first project', text: 'Run both commands in order. The first quietly sets up a project. The second prints its two jobs, squaring 3 and 7.', commands: [PREPARE, 'cat "$project/queues/jobs.txt"'],
      done: e => ran(e, /jobs\.txt/) && output(e, /^square3 /m) && output(e, /^square7 /m), reaction: 'Each line is a job ID, then the command a worker runs. ROTA appends a <code>--job_tag</code> to that command, so it can find the job\'s processes later.' },
    { target: '#win-storage .term-input', title: 'Submit it', text: 'Tell ROTA what one job needs: one CPU unit and 512 MiB, at most one worker at a time.', commands: [PILOT_SUBMIT],
      done: (e) => submitted(e, 'pilot'), reaction: 'The queue has a <b>batch_dir</b> for checking its status. Submission admits the jobs. They run one at a time as slots open.' },
    { target: '#win-storage .term-input', title: 'Check the answers', text: 'Wait for the pilot to finish, then read both results. If you see a missing file, let the clock run and try again.', commands: () => [batch('pilot') ? `rota queue-status --batch_dir ${batch('pilot')}` : null, 'cat "$project/results/3.txt" "$project/results/7.txt"'],
      done: (e) => ran(e, /results\//) && output(e, /^9$/m) && output(e, /^49$/m), reaction: '9 and 49, as advertised. A <code>done/job_ID.done</code> marker per job is how ROTA knows each one succeeded.' },
    { target: '#win-storage .term-input', title: 'Something bigger', text: `A second project waits in ${ANALYSIS}: queue A has 48 jobs of three to six minutes each.`, commands: [SUBMIT_A],
      done: (e) => submitted(e, 'A'), reaction: 'Watch A spread over both hosts. New starts are paced: each host adds a slot every few seconds.' },
    { target: '#pool-view .queues .empty, #pool-view .queue-card:last-child h3', title: 'A second queue', text: 'Now queue B, at the same priority, 50. Nothing running gets stopped to make room.', commands: [SUBMIT_B],
      done: (e) => submitted(e, 'B'), reaction: "When both queues have work at the same priority, B can take freed slots until their running counts balance." },
    { target: '#win-monitor-title', detail: 'priority', title: 'Pick a favourite', text: "Say you want B's results first. Raise its priority; the higher number wins.", commands: () => [batch('B') && `rota set-priority --batch_dir ${batch('B')} --schedule_priority 90`],
      done: (e) => controlled(e, 'set-priority', 'B') && latest(w, 'B').priority === 90, reaction: "Look for priority 90 in B’s row. B gets first choice of the next available slots. Jobs already running keep theirs." },
    { target: '#win-storage .term-input', title: 'Pause', text: 'Pausing stops new starts for a queue. Try it on A.', commands: () => [batch('A') && `rota pause --batch_dir ${batch('A')}`],
      done: (e) => controlled(e, 'pause', 'A'),
      reaction: 'Paused blocks new starts. On the next update, DRAINING means jobs are finishing. PENDING means the queue is waiting with none running.' },
    { target: '#win-storage .term-input', title: 'Resume', text: 'And let A start jobs again.', commands: () => [batch('A') && `rota resume --batch_dir ${batch('A')}`],
      done: (e) => controlled(e, 'resume', 'A'), reaction: 'Back in turn. Pause and resume, like priorities, affect future starts only.' },
    { target: '#win-storage .term-input', title: 'A dependency', text: 'Queue C summarizes B, so it should wait for B to succeed. <code>--after</code> holds it.', commands: () => [batch('B') && SUBMIT_C(w)],
      done: (e) => submitted(e, 'C'), reaction: 'While B is unfinished, C waits on <b>Dependency</b>. Check for B to complete with verified outputs before C can start.' },
    { target: '#cable-button', title: 'Lose a host', text: "Now some trouble. Pull the worker's network cable: it loses SSH and the shared drive together.", action: 'unplug',
      done: (e) => e.type === 'unplugged', reaction: "The coordinator can't reach worker any more, so it sends it no new plans." },
    { target: '#win-worker .term-input', title: 'Still running', text: 'Run <b>ps</b> on worker itself. Are any jobs still running there?', commands: ['ps'], host: 'worker',
      done: (e) => ran(e, /^\s*(ps|pgrep)/, 'worker'), reaction: "A missed lease never kills a job. The coordinator keeps charging these slots, because from where it sits it can't tell whether they're still running." },
    { target: '#pool-view [aria-label="worker"] .badge', title: 'The lease runs out', text: "Each plan carries a lease of 20 seconds. Watch worker's run out.", auto: true,
      done: () => { const h = w.sim.hosts.find((x) => x.id === 'worker'); return !h.reachable && lease(w.sim, h).expired; },
      reaction: 'Expired. Without its share, the worker already started nothing new; the expired lease keeps it that way until the coordinator reaches it again. storage carries on.' },
    { target: '#cable-button', title: 'Back online', text: 'Plug the cable back in.', action: 'plug', done: (e) => e.type === 'reconnected',
      reaction: () => {
        const queues = affected();
        const holds = queues.filter(held).map(q => q.runName);
        if (!queues.length) return 'No worker interruptions or holds in A, B or C. You can still practise checking for missing jobs.';
        return `Check <b>${queues.map(q => q.runName).join(', ')}</b> for interrupted jobs.${holds.length ? ' Failure hold on worker for ' + holds.join(', ') + '.' : ''} Verify outputs before accepting them.`;
      } },
    { target: '#win-storage .term-input', title: 'Audit before retrying',
      text: () => audit() ? `Check <b>${audit().runName}</b> with queue-status, then run reconcile to compare done markers with the queue. Use <b>Commands</b> to check other queues.`
        : 'Use Back to submit queue A at step 7, or Reset to start fresh.',
      commands: () => audit() ? auditCommands(audit()) : [],
      done: e => {
        const result = audit() && effect(e, 'reconciled', audit().runName);
        if (!result) return false;
        missing = result.missing;
        return true;
      },
      reaction: () => missing
        ? `${missing} missing. The retry list can include running and queued jobs. Recheck after the batch finishes and retires. Earlier <code>--rerun_missing</code> requests fail.`
        : 'All jobs have done markers. No retry is needed. Check any interrupted outputs separately.' },
    { target: '#win-monitor-title', detail: 'eta', title: 'When will it finish?', text: "Check ETA/End for each queue. The scheduler projects how slots will be shared as jobs finish.", commands: [ETA],
      done: (e) => ran(e, /monitor_pool_eta/) && output(e, /pool_eta_sec|^\{\}$/),
      reaction: () => w.sim.queues.some(q => !q.retired)
        ? 'Blank ETA? Wait for a job to finish and check again. <code>pool_eta_sec</code> includes freed slots. <code>allocation_eta_sec</code> assumes the same worker count.'
        : 'An empty result means no registered queues remain to forecast. Submit another queue to see estimates.' },
    { target: '#about-heading', title: "That's the tour", text: 'Keep typing, or open <b>Commands</b> for more. The real thing lives at <a href="https://github.com/NikVetr/rota">github.com/NikVetr/rota</a>, and the <a href="https://youtu.be/NRnLCDgYsQw">video</a> explains how it decides who runs.' },
  ];
}

export function createTour(root, app, onActive) {
  const phoneView = matchMedia('(max-width: 759px)');
  root.innerHTML = '<div class="tour-unit"><div class="bubble"></div></div>';
  const guide = createTourGuide(/** @type {HTMLElement} */ (root.querySelector('.tour-unit')), {
    guide: 'monte', panel: /** @type {HTMLElement} */ (root.querySelector('.bubble')), area: viewArea,
    onBack: () => go(index - 1), onNext: () => go(index + 1), onEnd: () => stop(), onReplay: () => start(0),
    onGuideReady: () => { if (active) place(false); }, onMoved: () => { if (active) place(false); },
  });
  const bubble = guide.panel;
  guide.body.innerHTML = '<h2 class="bubble-title"></h2><div class="bubble-text"></div><div class="bubble-commands"></div><p class="bubble-reaction"></p>';
  guide.head.insertAdjacentHTML('beforeend', '<button type="button" class="bubble-min" data-min aria-expanded="true" aria-label="Fold the tour away" title="Fold the tour away">–</button>');
  let list = steps(app);
  let index = 0, active = false, solved = new Set();

  let commandTarget = '';
  function targetSelector() {
    const step = list[index];
    if (commandTarget) return commandTarget;
    const detail = step.detail && `#dashboard [data-column="${step.detail}"]`;
    return detail && document.querySelector(detail) ? detail : step.target;
  }
  function targetRect() { return document.querySelector(targetSelector())?.getBoundingClientRect(); }
  function contextWindow() {
    const el = document.querySelector(targetSelector());
    return phoneView.matches || el?.id === 'cable-button' ? null : el?.closest('.term, .pool-view');
  }
  /** Where the page will have scrolled to once the target is in view (the scroll may still be under way). */
  function finalScroll() {
    if (phoneView.matches) return scrollY;
    const r = contextWindow()?.getBoundingClientRect() ?? targetRect(), h = innerHeight;
    let top = scrollY;
    // As scrollIntoView({block: 'nearest'}) does it: nothing if the window is in view, or fills the view already.
    if (r && r.top < 0 && r.bottom <= h) top += r.height > h ? r.bottom - h : r.top;
    else if (r && r.bottom > h && r.top >= 0) top += r.height > h ? r.top : r.bottom - h;
    return Math.max(0, Math.min(top, document.documentElement.scrollHeight - h));
  }
  /** The phone's sticky tabs, which Monte and the panel stay below. */
  const tabsFloor = () => {
    const tabs = phoneView.matches && document.querySelector('.tabs')?.getBoundingClientRect();
    return tabs ? Math.max(0, tabs.bottom) : 0;
  };
  /** The viewport in page coordinates, as it will be once the target has scrolled into view, less the phone's
   * sticky tabs: where Monte and the panel stay. */
  function viewArea() {
    const top = finalScroll(), floor = tabsFloor();
    return { left: scrollX, top: top + floor, width: document.documentElement.clientWidth, height: innerHeight - floor };
  }
  /** The panel glides beside the step's window (or, with motion off, appears there) with Monte peeking from behind
   * it: measured as the screen will be once the window has scrolled into view. */
  let lastCheck = 0;
  let last = /** @type {{panel: import('../../shared/tutorial/placement.js').Box, spot: import('../../shared/tutorial/peek.js').Spot | null} | null} */ (null);
  function place(glide) {
    const top = finalScroll(), dy = scrollY - top;
    const moved = (/** @type {{left: number, top: number, right: number, bottom: number}} */ b) => ({ left: b.left, right: b.right, top: b.top + dy, bottom: b.bottom + dy });
    const W = document.documentElement.clientWidth, floor = tabsFloor();
    const r = targetRect();
    const { text, controls } = obstacles({ exclude: [root], region: box(0, -dy, W, innerHeight) });
    const target = r && r.width ? moved(r) : null;
    const blocked = [...text, ...controls].map(moved), inside = panelContents(bubble), bounds = box(0, floor, W, innerHeight - floor);
    const geometry = root.classList.contains('folded') ? null : guide.geometry;   // folded to its header, Monte ducks away
    const context = contextWindow()?.getBoundingClientRect();
    const reveal = context ? [moved(context)] : [];
    const detail = list[index].reveal && document.querySelector(list[index].reveal)?.getBoundingClientRect();
    if (phoneView.matches && target && solved.has(index) && targetSelector().endsWith('.term-input')) {
      reveal.push({ ...target, top: Math.max(target.top - 150, floor + bubble.offsetHeight + 24) });
    }
    if (phoneView.matches && target && list[index].detail) {
      // A column heading needs the rows beneath it to make sense.
      reveal.push({ ...target, bottom: target.bottom + 80 });
    }
    if (phoneView.matches && detail && target) {
      // Reserve as many dashboard rows as fit above the panel, even on short phones.
      const bottom = Math.min(detail.bottom + dy, innerHeight - bubble.offsetHeight - 18);
      if (detail.top + dy < bottom) reveal.push({ ...moved(detail), bottom });
    }
    const arranged = last = arrangeBeside({ target, reveal, w: bubble.offsetWidth, h: bubble.offsetHeight, geometry, blocked, inside, bounds, previous: last });
    const p = arranged.panel;
    // Dragged aside, the panel stays put; Monte peeks from wherever it is.
    const pr = bubble.getBoundingClientRect();
    const spot = guide.pinned ? (geometry ? peekSpot({ geometry, panel: box(pr.left, pr.top, pr.width, pr.height), target: r && r.width ? r : null, blocked: [...text, ...controls], inside,
      bounds: box(0, floor, W, innerHeight - floor), prefer: guide.spot }) : null) : arranged.spot;
    guide.moveTo(p.left + scrollX, p.top + top, { spot, glide,
      target: target ? new DOMRect(target.left + scrollX, target.top + top, target.right - target.left, target.bottom - target.top) : null });
  }
  /** For tests: the visible guide (past the panel's edge and over it), the panel and the step's target, on screen. */
  function geometry() {
    const r = targetRect();
    return { guide: guide.guideBoxes(), panel: bubble.getBoundingClientRect().toJSON(), target: r?.toJSON() ?? null, reveal: [] };
  }

  function render(animate = true) {
    const s = list[index];
    guide.update({ index, total: list.length, ready: !s.done || solved.has(index) });
    bubble.classList.toggle('answered', solved.has(index));
    root.querySelector('.bubble-title').textContent = s.title;
    root.querySelector('.bubble-text').innerHTML = typeof s.text === 'function' ? s.text() : s.text;
    const box = root.querySelector('.bubble-commands');
    box.replaceChildren();
    const commands = (typeof s.commands === 'function' ? s.commands() : s.commands ?? []).filter(Boolean);
    if (s.commands && !commands.length && typeof s.text !== 'function') {
      root.querySelector('.bubble-text').append(' Use Back to submit the required queue first, or Reset to start fresh.');
    }
    for (const command of commands) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'suggest';
      b.title = `Put this in the ${s.host ?? 'storage'} window`;
      const code = document.createElement('code');
      code.textContent = command;
      b.append(code);
      b.addEventListener('click', () => {
        const host = s.host ?? 'storage';
        commandTarget = `#win-${host} .term-input`;
        app.insert(host, command);
        if (phoneView.matches) app.show(commandTarget, bubble.offsetHeight);
        place(false);
      });
      box.append(b);
    }
    if (s.action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'suggest action';
      b.textContent = s.action === 'unplug' ? '⏚ Pull the cable' : '⏚ Plug it back in';
      b.addEventListener('click', () => app.cable(s.action === 'plug'));
      box.append(b);
    }
    const reaction = root.querySelector('.bubble-reaction');
    reaction.innerHTML = solved.has(index) && s.reaction ? `<span aria-hidden="true">✓ </span>${typeof s.reaction === 'function' ? s.reaction() : s.reaction}` : '';
    const context = contextWindow();
    app.show(context ? `#${context.id}` : targetSelector(), bubble.offsetHeight);
    if (motionEnabled()) requestAnimationFrame(() => place(animate));
    else place(false);
  }

  /** Folded, the panel shows only its header, with the button that opens it again. */
  const fold = (folded) => {
    if (root.classList.contains('folded') === folded) return;
    root.classList.toggle('folded', folded);
    const button = root.querySelector('[data-min]');
    button.setAttribute('aria-expanded', String(!folded));
    button.textContent = folded ? '+' : '–';
    button.setAttribute('aria-label', folded ? 'Open the tour' : 'Fold the tour away');
    button.title = button.getAttribute('aria-label');
    if (active) requestAnimationFrame(() => place(false));
  };
  function go(i) {
    commandTarget = '';
    index = Math.max(0, Math.min(list.length - 1, i));
    fold(false);
    render();
  }
  function start(at = 0, entrance = undefined) {
    commandTarget = '';
    last = null;
    list = steps(app);
    active = true;
    onActive(true);
    root.hidden = false;
    solved = new Set();
    index = at;
    fold(false);
    guide.show(entrance, true);
    render(false);
  }
  function stop() {
    active = false;
    guide.hide().then(() => { if (!active) { root.hidden = true; onActive(false); } });
  }

  root.querySelector('[data-min]').addEventListener('click', () => fold(!root.classList.contains('folded')));
  bubble.addEventListener('keydown', (e) => {
    if (/** @type {HTMLElement} */ (e.target).closest('input')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); } else if (e.key === 'Escape') { e.preventDefault(); stop(); }
  });
  addEventListener('resize', () => { if (active) place(false); });

  return {
    start, stop, go, geometry,
    get active() { return active; }, get index() { return index; }, get length() { return list.length; },
    get peek() { return guide.spot?.edge ?? null; }, get pinned() { return guide.pinned; },
    /** Let the current step see an event; react if it completes the step. */
    notify(event) {
      if (!active) return;
      // The terminals and dashboard change as the simulation runs; Monte checks his edge is still clear, twice a
      // second at most.
      if (event.type === 'tick' && performance.now() - lastCheck > 500 && !guide.pinned) { lastCheck = performance.now(); place(false); }
      const s = list[index];
      if (!s.done) return;
      const passed = s.done(event);
      if (s.commands && event.type === 'run' && !passed) {
        solved.delete(index);
        bubble.classList.remove('answered');
        guide.update({ index, total: list.length, ready: false });
        const retired = event.result.lines.some(l => l.err && l.text.includes('registration is missing'));
        root.querySelector('.bubble-reaction').textContent = retired
          ? 'This batch is no longer registered. Submit a new queue with Commands or choose Reset for a fresh pool.'
          : event.result.code !== 0 ? 'The command failed. Check the terminal message and try again.' : '';
        place(false);
        return;
      }
      if (!passed || (solved.has(index) && event.type !== 'run')) return;
      commandTarget = '';
      solved.add(index);
      fold(false);
      render(false);
    },
  };
}
