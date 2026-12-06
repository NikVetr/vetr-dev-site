// The guided tour: Monte, the black-and-white cat from the site's footer, peeks from behind the tour panel (one unit,
// shared/tour-guide/), which glides beside the window each step is about, suggests the command, and notices when it is
// done. Monte peeks from the panel's edge facing that window and looks at it; the panel keeps clear of the window
// where the screen allows, and Monte covers no text or control (shared/tutorial/placement.js), staying out of sight
// where no edge has room. With motion off the panel is placed at once. The visitor can drag it aside, move it with the
// arrow keys on the panel's grip, or fold it to its header. The tour can be skipped, replayed and driven from the
// keyboard.
import { ANALYSIS } from '../core/scenario.js';
import { latest, PILOT_SUBMIT, PREPARE, SUBMIT_A, SUBMIT_B, SUBMIT_C, ETA } from './commands.js';
import { lease } from '../core/sim.js';
import { motionEnabled } from '../../shared/motion.js';
import { createTourGuide } from '../../shared/tour-guide/tour-guide.js';
import { arrangeBeside, box, obstacles, panelContents, peekSpot } from '../../shared/tutorial/placement.js';

/** The steps, in the brief's order. `done(e, world)` sees each run and simulation event. */
function steps(app) {
  const w = app.world;
  const batch = (run) => latest(w, run)?.batchDir;
  const ran = (e, re, host = 'storage') => e.type === 'run' && e.host === host && re.test(e.text);
  const submitted = (e, run) => e.type === 'run' && e.result.effects.some((x) => x.type === 'submitted' && w.sim.queues.find((q) => q.id === x.queue)?.runName === run);
  const controlled = (e, action, run) => e.type === 'run' && e.result.effects.some((x) => x.type === 'control' && x.action === action && w.sim.queues.find((q) => q.id === x.queue)?.runName === run);
  return [
    { target: '#win-storage-title', reveal: '#win-storage .term-input', title: 'Hello', text: "I'm Monte. This is a simulated ROTA pool: two machines, <b>storage</b> and <b>worker</b>, sharing a drive at /srv/cluster. Whatever you type runs against that simulation, in your browser, so nothing can break. I'll show you around; choose <b>End tour</b> if you'd rather poke at it yourself." },
    { target: '#win-storage .term-input', title: 'An idle pool', text: 'The pool has already been started. Ask the scheduler what it knows about it.', commands: ['rota pool-status'], done: (e) => ran(e, /pool-status/),
      reaction: 'state=ACTIVE, and no queues yet. live_cpu_units=12: storage lends the pool 4 CPU units, worker 8.' },
    { target: '#win-monitor-title', reveal: '#dashboard', title: 'The dashboard', text: '<code>rota monitor</code> is this tmux dashboard. Each host has a CPU pane and a MEM pane; CLUSTER I/O shows the pool and the shared drive; QUEUE PROGRESS lists every queue. For now, both hosts are idle.' },
    { target: '#win-storage .term-input', title: 'A first project', text: 'The first-job example makes a project with two jobs, one squaring 3 and one squaring 7.', commands: [PREPARE, 'cat "$project/queues/jobs.txt"'],
      done: () => w.prepared > 0, reaction: 'Each line is a job ID, then the command a worker runs. ROTA appends a <code>--job_tag</code> to that command, so it can find the job\'s processes later.' },
    { target: '#win-storage .term-input', title: 'Submit it', text: 'Tell ROTA what one job needs: one CPU unit and 512 MiB, at most one worker at a time.', commands: [PILOT_SUBMIT],
      done: (e) => submitted(e, 'pilot'), reaction: "Note the queue's <b>batch_dir</b>: every later command refers to the queue by it. With one worker allowed, the two jobs ran one after the other, each on whichever host would be least full afterward." },
    { target: '#win-storage .term-input', title: 'Check the answers', text: 'See the queue finish, then read what the jobs wrote.', commands: () => [batch('pilot') ? `rota queue-status --batch_dir ${batch('pilot')}` : null, 'cat "$project/results/3.txt" "$project/results/7.txt"'],
      done: (e) => ran(e, /results\/3\.txt/) && e.result.lines.some((l) => l.text === '9'), reaction: '9 and 49, as advertised. A <code>done/job_ID.done</code> marker per job is how ROTA knows each one succeeded.' },
    { target: '#win-storage .term-input', title: 'Something bigger', text: `A second project waits in ${ANALYSIS}: queue A has 48 jobs of three to six minutes each.`, commands: [SUBMIT_A],
      done: (e) => submitted(e, 'A'), reaction: 'Watch A spread over both hosts. New starts are paced: each host adds a slot every few seconds.' },
    { target: '#pool-view .queues .empty, #pool-view .queue-card:last-child h3', title: 'A second queue', text: 'Now queue B, at the same priority, 50. Nothing running gets stopped to make room.', commands: [SUBMIT_B],
      done: (e) => submitted(e, 'B'), reaction: "As A's jobs finish, B takes the freed slots until the two run equal numbers. Equal priorities progress together." },
    { target: '#win-monitor-title', detail: 'priority', title: 'Pick a favourite', text: "Say you want B's results first. Raise its priority; the higher number wins.", commands: () => [batch('B') && `rota set-priority --batch_dir ${batch('B')} --schedule_priority 90`],
      done: (e) => controlled(e, 'set-priority', 'B'), reaction: "From now on B gets every slot that frees up, while A's running jobs carry on (priority decides who gets the next slot, never who keeps one). B's Priority column now reads 90 (#1)." },
    { target: '#win-storage .term-input', title: 'Pause', text: 'Pausing stops new starts for a queue. Try it on A.', commands: () => [batch('A') && `rota pause --batch_dir ${batch('A')}`],
      done: (e) => controlled(e, 'pause', 'A'),
      reaction: () => (latest(w, 'A')?.lifecycle === 'DRAINING'
        ? 'A is DRAINING: its running jobs finish, and nothing new starts. Its Admission reads Paused.'
        : "A has no jobs running just now (B took its slots), so it simply waits, PENDING, with Admission Paused.") },
    { target: '#win-storage .term-input', title: 'Resume', text: 'And let A start jobs again.', commands: () => [batch('A') && `rota resume --batch_dir ${batch('A')}`],
      done: (e) => controlled(e, 'resume', 'A'), reaction: 'Back in turn. Pause and resume, like priorities, affect future starts only.' },
    { target: '#win-storage .term-input', title: 'A dependency', text: 'Queue C summarizes B, so it should wait for B to succeed. <code>--after</code> holds it.', commands: () => [batch('B') && SUBMIT_C(w)],
      done: (e) => submitted(e, 'C'), reaction: 'C shows Admission <b>Dependency</b>. It unlocks only when B is COMPLETED, every job with a done marker.' },
    { target: '#cable-button', title: 'Lose a host', text: "Now some trouble. Pull the worker's network cable: it loses SSH and the shared drive together.", action: 'unplug',
      done: (e) => e.type === 'unplugged', reaction: "The coordinator can't reach worker any more, so it sends it no new plans." },
    { target: '#win-worker .term-input', title: 'Still running', text: 'This window is a shell on the worker itself. Its jobs are still there.', commands: ['ps'], host: 'worker',
      done: (e) => ran(e, /^\s*(ps|pgrep)/, 'worker'), reaction: "A missed lease never kills a job. The coordinator keeps charging these slots, because from where it sits it can't tell whether they're still running." },
    { target: '#pool-view [aria-label="worker"] .badge', title: 'The lease runs out', text: "Each plan carries a lease of 20 seconds. Watch worker's run out.", auto: true,
      done: () => { const h = w.sim.hosts.find((x) => x.id === 'worker'); return !h.reachable && lease(w.sim, h).expired; },
      reaction: 'Expired. Without its share, the worker already started nothing new; the expired lease keeps it that way until the coordinator reaches it again. storage carries on.' },
    { target: '#cable-button', title: 'Back online', text: 'Plug the cable back in.', action: 'plug', done: (e) => e.type === 'reconnected',
      reaction: () => {
        const a = latest(w, 'A');
        const failed = a ? a.jobs.filter((j) => j.outcome === 'infrastructure_failed').length : 0;
        return failed
          ? `${failed} of A's jobs ended while the drive was gone and could not write a done marker, so A has a <b>failure hold</b> on worker. Jobs still running when the cable came back will finish, but their open files on the share were revoked.`
          : "The jobs that ran across the outage will finish, but their open files on the share were revoked, so ROTA records each as a <b>share interruption</b> for you to check.";
      } },
    { target: '#win-storage .term-input', title: 'Audit before retrying', text: "ROTA re-runs nothing by itself. Look at A's records, then compare its done markers with its queue.",
      commands: () => [batch('A') && `rota queue-status --batch_dir ${batch('A')} | grep -E 'share_interrupted|failure_holds|lifecycle'`, `rota reconcile --model_dir ${ANALYSIS} --queue a.txt`],
      done: (e) => ran(e, /reconcile/), reaction: 'reconcile wrote a retry queue of the missing jobs. While A is still running, missing includes jobs that haven\u2019t started yet, which is why <code>--rerun_missing</code> waits until A finishes. Clear a hold with <code>reset-failures</code>, accept checked outputs with <code>confirm-interrupted-jobs</code>, and once A finishes, <code>--rerun_missing</code> resubmits only what is missing. All are under <b>Commands</b>.' },
    { target: '#win-monitor-title', detail: 'eta', title: 'When will it finish?', text: "The ETA/End column replays the scheduler's own allocation each time a job should finish, so when one queue ends, the next one's forecast moves earlier.", commands: [ETA],
      done: (e) => ran(e, /monitor_pool_eta/), reaction: '<code>pool_eta_sec</code> counts capacity other queues will free; <code>allocation_eta_sec</code> keeps today\'s worker count.' },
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
    if (phoneView.matches && detail && target && detail.bottom + dy + bubble.offsetHeight + 20 <= innerHeight) reveal.push(moved(detail));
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
    root.querySelector('.bubble-title').textContent = s.title;
    root.querySelector('.bubble-text').innerHTML = s.text;
    const box = root.querySelector('.bubble-commands');
    box.replaceChildren();
    const commands = (typeof s.commands === 'function' ? s.commands() : s.commands ?? []).filter(Boolean);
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
      if (!s.done || solved.has(index) || !s.done(event)) return;
      commandTarget = '';
      solved.add(index);
      fold(false);
      render(false);
    },
  };
}
