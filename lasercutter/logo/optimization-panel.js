import { byId as $ } from './controls.js';
/* Runs an immutable design snapshot off the UI thread when workers are available. */
(function (global) {
  'use strict';
  const copy = (v) =>
    Array.isArray(v)
      ? v.map(copy)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]))
        : v;
  const CANCEL_GRACE_MS = 1500;
  function createRun(request, options = {}) {
    if (!global.OptimizerJob) throw new Error('OptimizerRunner needs OptimizerJob.');
    const captured = copy(request);
    let worker = null,
      cancelTimer = null,
      cancelled = false,
      settled = false,
      started = false,
      lastProgress = null;
    let mode = typeof global.Worker === 'function' ? 'worker' : 'cooperative';
    let resolvePromise, rejectPromise;
    const promise = new Promise((resolve, reject) => {
      resolvePromise = resolve;
      rejectPromise = reject;
    });
    function cleanup() {
      if (cancelTimer !== null) {
        global.clearTimeout(cancelTimer);
        cancelTimer = null;
      }
      if (worker) {
        worker.onmessage = null;
        worker.onerror = null;
        worker.onmessageerror = null;
        try {
          worker.terminate();
        } catch (error) {}
        worker = null;
      }
    }
    function resolve(result) {
      if (settled) return;
      settled = true;
      cleanup();
      resolvePromise(result);
    }
    function reject(error) {
      if (settled) return;
      if (cancelled) {
        resolve(cancelResult('Search cancelled before the interrupted job could return its proposals.'));
        return;
      }
      settled = true;
      cleanup();
      rejectPromise(error);
    }
    function progress(value) {
      if (settled) return;
      lastProgress = copy(value);
      if (typeof options.onProgress === 'function') options.onProgress({ ...copy(value), mode });
    }
    function cancelResult(message) {
      return global.OptimizerJob.cancelledResult(captured, lastProgress, message);
    }
    function cooperative() {
      if (settled) return;
      cleanup();
      mode = 'cooperative';
      if (cancelled) {
        resolve(cancelResult('Search cancelled before the fallback started.'));
        return;
      }
      Promise.resolve()
        .then(() => global.OptimizerJob.execute(captured, progress, () => cancelled))
        .then(resolve, reject);
    }
    function startWorker() {
      try {
        worker = new global.Worker(new URL('./optimizer.worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = (event) => {
          if (settled) return;
          const message = event.data || {};
          try {
            if (message.type === 'ready') {
              if (started) return;
              if (cancelled) {
                resolve(cancelResult('Search cancelled before the worker started.'));
                return;
              }
              // Startup succeeds before the snapshot is sent. Errors while loading the
              // worker modules can therefore fall back without launching two jobs.
              worker.postMessage({ type: 'run', request: captured });
              started = true;
            } else if (message.type === 'progress') progress(message.progress);
            else if (message.type === 'result') resolve(message.result);
            else if (message.type === 'error') {
              const error = new Error(message.error?.message || 'The optimizer worker failed.');
              error.name = message.error?.name || 'Error';
              reject(error);
            }
          } catch (error) {
            if (!started) cooperative();
            else reject(error);
          }
        };
        worker.onerror = (event) => {
          event?.preventDefault?.();
          if (settled) return;
          if (!started) {
            cooperative();
            return;
          }
          reject(new Error(event?.message || 'The optimizer worker stopped unexpectedly.'));
        };
        worker.onmessageerror = () => reject(new Error('The optimizer worker returned an unreadable message.'));
      } catch (error) {
        cooperative();
      }
    }
    function cancel() {
      if (settled || cancelled) return;
      cancelled = true;
      if (worker) {
        try {
          worker.postMessage({ type: 'cancel' });
        } catch (error) {
          resolve(cancelResult('Search cancelled; the worker was stopped before it returned its proposals.'));
          return;
        }
        // Normal jobs yield between builds and return their completed frontier. If
        // a stalled worker cannot respond, stop it without pretending its search
        // completed or inventing candidates from the last numeric progress report.
        cancelTimer = global.setTimeout(
          () =>
            resolve(
              cancelResult('Search cancelled; the worker was stopped before completed proposals could be returned.'),
            ),
          CANCEL_GRACE_MS,
        );
      }
    }
    // A microtask lets the caller store the run handle (and cancel immediately)
    // before preparation/progress callbacks or synchronous worker setup occur.
    Promise.resolve()
      .then(() => {
        if (cancelled) {
          resolve(cancelResult('Search cancelled before it started.'));
          return;
        }
        if (mode === 'worker') startWorker();
        else cooperative();
      })
      .catch(reject);
    return {
      promise,
      cancel,
      get mode() {
        return mode;
      },
    };
  }
  global.OptimizerRunner = {
    createRun,
    cancelGraceMs: CANCEL_GRACE_MS,
    workerBootstrapFile: 'optimizer_worker.js',
    version: '1.0.0',
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.OptimizerRunner;
})(typeof window === 'undefined' ? globalThis : window);

/* A bounded stability search proposes changes; the user chooses what to apply. */
(function (global) {
  'use strict';
  const KEYS = ['baseDepth', 'baseWidth', 'stem', 'railHeight'];
  const LABELS = {
    baseDepth: 'Base depth',
    baseWidth: 'Base width',
    stem: 'Exposed post height',
    railHeight: 'Hidden rail height',
  };
  const PRESENTATION = new Set([
    'view',
    'explode',
    'showFront',
    'showBack',
    'showMetal',
    'showBase',
    'pocketTone',
    'grain',
    'concept',
  ]);
  const DEFAULTS = {
    goal: 'target',
    maxChangePercent: 30,
    budget: 80,
    preserveTilt: true,
    enabled: ['baseDepth', 'baseWidth', 'stem'],
    bounds: {},
  };
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const stable = (x) => JSON.stringify(sort(x));
  function sort(x) {
    return Array.isArray(x)
      ? x.map(sort)
      : x && typeof x === 'object'
        ? Object.fromEntries(
            Object.keys(x)
              .sort()
              .map((k) => [k, sort(x[k])]),
          )
        : x;
  }
  function physicalState(state) {
    return Object.fromEntries(Object.entries(state).filter(([k]) => !PRESENTATION.has(k)));
  }
  /** @param {Partial<typeof DEFAULTS>} [raw] */
  function normalizeSettings(raw = {}) {
    const d = copy(DEFAULTS);
    if (!raw || typeof raw !== 'object') return d;
    if (['target', 'maximize'].includes(raw.goal)) d.goal = raw.goal;
    if (Number.isFinite(raw.maxChangePercent)) d.maxChangePercent = Math.max(0, Math.min(300, raw.maxChangePercent));
    if (Number.isFinite(raw.budget)) d.budget = Math.max(1, Math.min(500, Math.round(raw.budget)));
    if (typeof raw.preserveTilt === 'boolean') d.preserveTilt = raw.preserveTilt;
    if (Array.isArray(raw.enabled)) d.enabled = KEYS.filter((k) => raw.enabled.includes(k));
    if (raw.bounds && typeof raw.bounds === 'object')
      for (const key of KEYS) {
        const v = raw.bounds[key];
        if (v && Number.isFinite(v.min) && Number.isFinite(v.max)) d.bounds[key] = { min: v.min, max: v.max };
      }
    return d;
  }
  function analysisSnapshot(a) {
    return {
      densityOverrides: copy(a.densityOverrides || {}),
      pushPercent: a.pushPercent ?? 100,
      frictionEnabled: !!a.frictionEnabled,
      frictionCoefficient: a.frictionCoefficient ?? 0.4,
    };
  }
  function signature(state, appearance) {
    return stable({
      state: physicalState(state),
      analysis: analysisSnapshot(appearance),
      referenceForceN: appearance.referenceForceN ?? 1,
      reserveTarget: appearance.reserveTarget ?? 2,
      optimizer: normalizeSettings(appearance.optimizer),
    });
  }
  function create(options) {
    const { getState, getAppearance, getEngraving, onSettings, onApply, formatDimension, onReport } = options;
    const doc = global.document,
      all = (s) => Array.from(doc.querySelectorAll(s));
    const text = (id, v) => {
      if ($(id)) $(id).textContent = v;
    };
    const hide = (id, v) => {
      if ($(id)) $(id).hidden = v;
    };
    const settings = () => normalizeSettings(getAppearance().optimizer);
    const unitScale = () => (getAppearance().units === 'in' ? 1 / 25.4 : 1);
    const force = (n) =>
      Number.isFinite(n)
        ? Number(n.toFixed(3)) +
          ' N' +
          (getAppearance().units !== 'mm' ? ' / ' + Number((n / 4.4482216152605).toFixed(3)) + ' lbf' : '')
        : '—';
    const number = (v) => (Number.isFinite(v) ? Number(v.toFixed(3)).toString() : '—');
    const numInput = (el) =>
      String(el.value).trim() !== '' && Number.isFinite(Number(el.value)) ? Number(el.value) : null;
    let rows = [],
      run = null,
      busy = false,
      epoch = 0,
      result = null,
      request = null,
      runSignature = null,
      appliedState = null,
      stale = false,
      selectedId = null,
      transaction = false,
      status = '';
    const selected = () =>
      result?.frontier?.find((c) => c.id === selectedId) ||
      (result?.baseline?.id === selectedId && result.baseline) ||
      result?.recommended ||
      null;
    const fresh = () => !!result && !stale && !busy;
    function updateSettings(patch) {
      onSettings({ optimizer: normalizeSettings({ ...settings(), ...patch }) });
    }
    function variablesFor(state, allKeys = false) {
      const cfg = settings(),
        vars = global.StabilityOptimizer.defaultVariables(state, {
          maxChangePercent: cfg.maxChangePercent,
          keys: allKeys ? KEYS : cfg.enabled,
        });
      return vars.map((v) => (cfg.bounds[v.key] ? { ...v, ...cfg.bounds[v.key] } : v));
    }
    function buildRows() {
      const box = $('opt-variables');
      if (!box) return;
      box.replaceChildren();
      rows = [];
      for (const key of KEYS) {
        const row = doc.createElement('div'),
          label = doc.createElement('label'),
          check = doc.createElement('input'),
          name = doc.createElement('span'),
          from = doc.createElement('input'),
          to = doc.createElement('input'),
          dash = doc.createElement('span'),
          range = doc.createElement('div');
        row.className = 'opt-variable';
        label.className = 'opt-variable-name';
        check.type = 'checkbox';
        check.dataset.optKey = key;
        check.setAttribute('aria-label', 'Allow ' + LABELS[key].toLowerCase() + ' to change');
        name.textContent = LABELS[key];
        label.append(check, name);
        from.type = to.type = 'number';
        from.step = to.step = 'any';
        from.setAttribute('aria-label', LABELS[key] + ' minimum');
        to.setAttribute('aria-label', LABELS[key] + ' maximum');
        from.dataset.optBound = 'min';
        to.dataset.optBound = 'max';
        from.dataset.optKey = to.dataset.optKey = key;
        range.className = 'opt-bound-range';
        dash.textContent = 'to';
        range.append(from, dash, to);
        row.append(label, range);
        box.appendChild(row);
        check.addEventListener('change', () => {
          const enabled = settings().enabled.filter((k) => k !== key);
          if (check.checked) enabled.push(key);
          updateSettings({ enabled });
        });
        const edited = () => {
          const lo = numInput(from),
            hi = numInput(to),
            start = getState()[key],
            scale = unitScale();
          if (
            lo === null ||
            hi === null ||
            lo / scale > start + 1e-7 ||
            hi / scale < start - 1e-7 ||
            lo > hi ||
            lo < 0
          ) {
            status = 'Bounds must include the current ' + LABELS[key].toLowerCase() + '.';
            refresh();
            return;
          }
          const bounds = { ...settings().bounds, [key]: { min: lo / scale, max: hi / scale } };
          updateSettings({ bounds });
        };
        from.addEventListener('change', edited);
        to.addEventListener('change', edited);
        rows.push({ key, check, from, to, row });
      }
    }
    function updateControls() {
      const s = getState(),
        cfg = settings(),
        a = getAppearance(),
        vars = variablesFor(s, true),
        scale = unitScale(),
        isM = s.logo !== 'rp';
      hide('optimizer-panel', isM);
      if (isM) return;
      for (const row of rows) {
        const v = vars.find((v) => v.key === row.key),
          enabled = cfg.enabled.includes(row.key);
        row.check.checked = enabled;
        row.check.disabled = busy;
        row.from.value = Number((v.min * scale).toPrecision(9));
        row.to.value = Number((v.max * scale).toPrecision(9));
        row.from.disabled = row.to.disabled = busy || !enabled;
        row.row.classList.toggle('opt-locked', !enabled);
      }
      text(
        'opt-bound-unit',
        a.units === 'in' ? 'Limits in inches' : 'Limits in mm' + (a.units === 'both' ? ' · readouts show both' : ''),
      );
      text(
        'opt-stock-note',
        'Locked stock: logo ' +
          formatDimension(s.wood, 3) +
          ' / ' +
          formatDimension(s.backWood, 3) +
          '; base ' +
          formatDimension(s.baseWood, 3) +
          ' / ' +
          formatDimension(s.upperWood, 3) +
          '; metal ' +
          formatDimension(s.metal, 3) +
          '.',
      );
      text(
        'opt-target-note',
        'Target ' +
          force((a.referenceForceN ?? 1) * (a.reserveTarget ?? 2)) +
          ' = ' +
          number(a.referenceForceN ?? 1) +
          ' N reference × ' +
          number(a.reserveTarget ?? 2) +
          ' reserve. Uses the weakest direction at ' +
          number(a.pushPercent ?? 100) +
          '% of assembly height.',
      );
      for (const id of ['opt-change-range', 'opt-change-value'])
        if ($(id)) {
          $(id).value = cfg.maxChangePercent;
          $(id).disabled = busy;
        }
      if ($('opt-change-range')) $('opt-change-range').max = String(Math.max(60, cfg.maxChangePercent));
      if ($('opt-preserve-tilt')) {
        $('opt-preserve-tilt').checked = cfg.preserveTilt;
        $('opt-preserve-tilt').disabled = busy;
      }
      for (const el of all('[data-opt-goal]')) {
        el.setAttribute('aria-pressed', String(el.dataset.optGoal === cfg.goal));
        el.disabled = busy;
      }
      for (const el of all('[data-opt-budget]')) {
        el.setAttribute('aria-pressed', String(Number(el.dataset.optBudget) === cfg.budget));
        el.disabled = busy;
      }
      if ($('opt-reset-bounds')) $('opt-reset-bounds').disabled = busy;
      if ($('opt-run')) {
        $('opt-run').disabled = busy || !cfg.enabled.length;
        $('opt-run').textContent = busy ? 'Searching…' : 'Search current design';
      }
      hide('opt-stop', !busy);
      if ($('opt-stop')) $('opt-stop').disabled = !busy;
      text(
        'opt-status',
        status ||
          (!cfg.enabled.length
            ? 'Unlock at least one dimension to search.'
            : 'Searches propose changes. The model stays as it is until you choose Apply.'),
      );
    }
    function invalidate(message) {
      if (run) {
        epoch++;
        run.cancel();
        run = null;
      }
      busy = false;
      hide('opt-progress', true);
      if (result || request) stale = true;
      appliedState = null;
      status = message || 'The design or analysis changed. Run a new search to compare this setup.';
    }
    function checkFreshness() {
      if (transaction || !runSignature) return;
      const current = signature(getState(), getAppearance()),
        expected = appliedState
          ? signature(appliedState, {
              ...getAppearance(),
              optimizer: request.settings,
              ...request.referenceSettings,
              ...request.analysis,
            })
          : runSignature;
      if (current !== expected && !stale) invalidate();
    }
    function node(tag, attrs = {}, value) {
      const el = doc.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      if (value !== undefined) el.textContent = value;
      return el;
    }
    function choose(id) {
      if (result?.frontier?.some((c) => c.id === id) || result?.baseline?.id === id) {
        selectedId = id;
        renderResults();
      }
    }
    function drawChart() {
      const svg = $('opt-chart');
      if (!svg) return;
      svg.replaceChildren();
      if (!result?.baseline?.valid) return;
      const points = result.frontier || [],
        base = result.baseline,
        chosen = selected(),
        w = 270,
        h = 190,
        left = 40,
        right = 12,
        top = 27,
        bottom = 36;
      const maxX = Math.max(1, ...points.map((c) => c.changeScore)) * 1.06,
        maxY = Math.max(result.targetForceN || 0, base.objectiveN, ...points.map((c) => c.objectiveN)) * 1.1;
      const x = (v) => left + (v / maxX) * (w - left - right),
        y = (v) => h - bottom - (v / maxY) * (h - top - bottom);
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      svg.setAttribute('role', 'group');
      svg.setAttribute(
        'aria-label',
        'Tipping force versus change score. Click a proposal, or use the proposal slider below.',
      );
      svg.append(node('text', { x: left, y: 14, class: 'opt-chart-title' }, 'Weakest tipping force · N'));
      for (let i = 0; i <= 3; i++) {
        const value = (maxY * i) / 3;
        svg.append(
          node('line', { x1: left, y1: y(value), x2: w - right, y2: y(value), stroke: '#dde2da' }),
          node(
            'text',
            { x: left - 6, y: y(value) + 3, 'text-anchor': 'end', class: 'opt-chart-tick' },
            Number(value.toFixed(1)),
          ),
        );
      }
      svg.append(node('line', { x1: left, y1: y(0), x2: w - right, y2: y(0), stroke: '#8a978c' }));
      for (let i = 0; i <= 2; i++) {
        const value = (maxX * i) / 2;
        svg.append(
          node(
            'text',
            { x: x(value), y: h - bottom + 15, 'text-anchor': 'middle', class: 'opt-chart-tick' },
            Number(value.toFixed(0)),
          ),
        );
      }
      svg.append(
        node(
          'text',
          { x: (left + w - right) / 2, y: h - 3, 'text-anchor': 'middle', class: 'opt-chart-tick' },
          'Combined change score →',
        ),
      );
      svg.append(
        node('line', {
          x1: left,
          y1: y(result.targetForceN),
          x2: w - right,
          y2: y(result.targetForceN),
          stroke: '#ad7950',
          'stroke-dasharray': '4 3',
        }),
        node(
          'text',
          {
            x: w - right,
            y: y(result.targetForceN) - 5,
            'text-anchor': 'end',
            class: 'opt-chart-tick',
            fill: '#80522c',
          },
          'target',
        ),
      );
      if (points.length > 1)
        svg.append(
          node('polyline', {
            points: points.map((c) => x(c.changeScore) + ',' + y(c.objectiveN)).join(' '),
            fill: 'none',
            stroke: '#8ca995',
            'stroke-width': 1.5,
          }),
        );
      for (const c of points) {
        const active = c.id === chosen?.id,
          g = node('g', {
            'data-candidate': c.id,
            role: 'button',
            tabindex: '0',
            'aria-label': 'Proposal, change score ' + number(c.changeScore) + ', tipping force ' + force(c.objectiveN),
            'aria-pressed': String(active),
            class: 'opt-chart-point',
          });
        g.append(
          node('circle', { cx: x(c.changeScore), cy: y(c.objectiveN), r: 10, fill: 'transparent' }),
          node('circle', {
            cx: x(c.changeScore),
            cy: y(c.objectiveN),
            r: active ? 5.5 : 3.5,
            fill: c.changeScore === 0 ? '#8d7765' : active ? '#264b3a' : '#5a8870',
            stroke: '#fffefa',
            'stroke-width': active ? 1.5 : 0.8,
          }),
        );
        g.addEventListener('click', () => choose(c.id));
        g.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            choose(c.id);
          }
        });
        svg.append(g);
      }
    }
    function renderResults() {
      hide('opt-results', !result?.baseline?.valid);
      if (!result?.baseline?.valid) return;
      const base = result.baseline,
        c = selected();
      if (!c) return;
      text(
        'opt-stale',
        stale ? 'These results belong to an earlier design or analysis. Run a new search before applying them.' : '',
      );
      hide('opt-stale', !stale);
      const achieved = c.objectiveN >= result.targetForceN - 1e-9;
      text(
        'opt-result-summary',
        result.goal === 'maximize'
          ? result.recommendations?.strongest?.objectiveN > base.objectiveN + 1e-9
            ? 'The strongest feasible proposal found is available. Compare it with the smaller-change alternatives.'
            : 'No stronger feasible proposal was found within these limits and this search budget.'
          : result.status === 'already-meets-target'
            ? 'Your starting design already meets the target. No change is needed.'
            : result.targetReached
              ? 'A target-reaching proposal was found. Compare it with the smaller-change alternatives.'
              : 'Target not reached in this search. You can expand the limits, increase the search budget, or select a lower-change improvement.',
      );
      if (result.cancelled)
        text(
          'opt-result-summary',
          'Search stopped early. These are the best completed proposals; the search is incomplete.',
        );
      const choices = $('opt-choice-buttons');
      if (choices) {
        choices.replaceChildren();
        const names = [
          ['leastChangeToTarget', 'Least change to target'],
          ['balanced', 'Balanced'],
          ['strongest', 'Strongest found'],
        ];
        for (const [key, name] of names) {
          const candidate = result.recommendations?.[key];
          if (!candidate) continue;
          const button = doc.createElement('button');
          button.type = 'button';
          button.textContent = name;
          button.dataset.optCandidate = candidate.id;
          button.setAttribute('aria-pressed', String(candidate.id === c.id));
          button.addEventListener('click', () => choose(candidate.id));
          choices.appendChild(button);
        }
      }
      const index = Math.max(
        0,
        result.frontier.findIndex((p) => p.id === c.id),
      );
      if ($('opt-proposal-range')) {
        $('opt-proposal-range').min = String(0);
        $('opt-proposal-range').max = String(Math.max(0, result.frontier.length - 1));
        $('opt-proposal-range').value = String(index);
        $('opt-proposal-range').disabled = result.frontier.length < 2;
      }
      text(
        'opt-selected-label',
        (c.changeScore < 1e-8 ? 'Starting design' : 'Proposal ' + (index + 1) + ' of ' + result.frontier.length) +
          ' · score ' +
          number(c.changeScore),
      );
      text(
        'opt-selected-target',
        achieved ? 'Selected proposal reaches the target.' : 'Selected proposal is below the target.',
      );
      const body = $('opt-changes');
      if (body) {
        body.replaceChildren();
        for (const v of result.variables || []) {
          const tr = doc.createElement('tr');
          for (const val of [
            v.label || LABELS[v.key],
            formatDimension(base.state[v.key], 2),
            formatDimension(c.state[v.key], 2),
          ]) {
            const td = doc.createElement('td');
            td.textContent = val;
            tr.appendChild(td);
          }
          body.appendChild(tr);
        }
      }
      const mb = base.metrics,
        mc = c.metrics;
      const rows = [
        ['Weakest push', force(base.objectiveN), force(c.objectiveN)],
        ['Ideal tilt', number(mb.idealTiltDeg ?? mb.tiltDeg) + '°', number(mc.idealTiltDeg ?? mc.tiltDeg) + '°'],
        ['Mass', number(mb.massG) + ' g', number(mc.massG) + ' g'],
      ];
      const metrics = $('opt-metrics');
      if (metrics) {
        metrics.replaceChildren();
        for (const values of rows) {
          const tr = doc.createElement('tr');
          for (const v of values) {
            const td = doc.createElement('td');
            td.textContent = v;
            tr.appendChild(td);
          }
          metrics.appendChild(tr);
        }
      }
      const improvement = base.objectiveN > 0 ? (c.objectiveN / base.objectiveN - 1) * 100 : null;
      text(
        'opt-gain',
        Number.isFinite(improvement)
          ? (improvement >= 0 ? '+' : '') +
              number(improvement) +
              '% weakest-direction tipping force. All stock gauges stay unchanged.'
          : 'All stock gauges stay unchanged.',
      );
      text(
        'opt-search-detail',
        (result.stats?.evaluations || 0) +
          ' candidates evaluated; ' +
          (result.stats?.invalid || 0) +
          ' rejected. ' +
          (result.stats?.elapsedMs ? number(result.stats.elapsedMs / 1000) + ' s. ' : '') +
          'Best found within the limits; a global optimum is not guaranteed.',
      );
      const rejected = Object.entries(result.invalidReasons || {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([reason, count]) => count + ' × ' + reason);
      text('opt-rejections', rejected.join(' '));
      hide('opt-rejections', !rejected.length);
      text(
        'opt-constraints',
        (request?.preserveTilt ? 'Tilt tolerance is preserved. ' : '') +
          'Exact-model checks cover pockets, screw geometry and engraving fit. Sliding, flexibility and joint looseness can still control real behavior.',
      );
      if ($('opt-apply')) {
        $('opt-apply').disabled = !fresh() || stable(physicalState(getState())) === stable(physicalState(c.state));
        $('opt-apply').textContent = c.changeScore < 1e-8 ? 'Use starting design' : 'Apply selected proposal';
      }
      if ($('opt-restore')) $('opt-restore').disabled = !fresh() || !appliedState;
      if ($('opt-export')) $('opt-export').disabled = busy;
      drawChart();
    }
    function refresh() {
      checkFreshness();
      updateControls();
      renderResults();
    }
    async function start() {
      if (busy || getState().logo !== 'rp') return null;
      const s = copy(getState()),
        a = getAppearance(),
        cfg = settings(),
        current = signature(s, a);
      let variables;
      try {
        variables = variablesFor(s);
        if (!variables.length) throw new Error('Unlock at least one dimension.');
        for (const v of variables)
          if (v.min > s[v.key] + 1e-8 || v.max < s[v.key] - 1e-8 || v.min > v.max)
            throw new Error(
              'The bounds for ' + v.label + ' must contain its current value. Use Reset limits to recenter them.',
            );
      } catch (error) {
        status = error.message;
        refresh();
        return null;
      }
      request = {
        baseline: s,
        variables,
        analysis: analysisSnapshot(a),
        engraving: copy(getEngraving() || null),
        preserveTilt: cfg.preserveTilt,
        targetForceN: (a.referenceForceN ?? 1) * (a.reserveTarget ?? 2),
        goal: cfg.goal,
        budget: cfg.budget,
        settings: cfg,
        referenceSettings: { referenceForceN: a.referenceForceN ?? 1, reserveTarget: a.reserveTarget ?? 2 },
      };
      result = null;
      selectedId = null;
      appliedState = null;
      stale = false;
      runSignature = current;
      busy = true;
      status = 'Checking the starting geometry…';
      const token = ++epoch;
      refresh();
      try {
        run = global.OptimizerRunner.createRun(copy(request), {
          onProgress: (p) => {
            if (token !== epoch) return;
            status =
              'Checked ' +
              p.evaluations +
              ' / ' +
              p.budget +
              ' proposals' +
              (Number.isFinite(p.bestForceN) ? ' · best ' + force(p.bestForceN) : '') +
              '.';
            text('opt-status', status);
            if ($('opt-progress')) {
              $('opt-progress').max = p.budget;
              $('opt-progress').value = p.evaluations;
            }
          },
        });
        hide('opt-progress', false);
        const completed = await run.promise;
        if (token !== epoch) return null;
        run = null;
        busy = false;
        checkFreshness();
        if (stale) {
          refresh();
          return null;
        }
        result = completed;
        selectedId = result.recommended?.id || result.baseline?.id;
        status = result.message || 'Search complete. Choose a proposal to review.';
        if (!result.baseline?.valid && result.baseline?.metrics?.reason) status += ' ' + result.baseline.metrics.reason;
        if (result.status === 'cancelled' && !result.baseline)
          status = 'Search stopped. The sculpture was not changed.';
        hide('opt-progress', true);
        refresh();
        return copy(result);
      } catch (error) {
        if (token !== epoch) return null;
        run = null;
        busy = false;
        status = 'Search could not finish: ' + error.message;
        hide('opt-progress', true);
        refresh();
        return null;
      }
    }
    function cancel() {
      if (!run) return;
      status = 'Stopping after the current geometry check…';
      text('opt-status', status);
      run.cancel();
    }
    function applyCandidate(candidate, restore = false) {
      checkFreshness();
      if (!fresh() || !candidate?.valid)
        return { valid: false, reason: 'Run a fresh search before applying a proposal.' };
      const expected = copy(getState()),
        keys = result.variables.map((v) => v.key);
      transaction = true;
      let response;
      try {
        response = onApply({ candidate: copy(candidate.state), keys, expected });
      } catch (error) {
        response = { valid: false, reason: error.message };
      } finally {
        transaction = false;
      }
      if (!response?.valid) {
        status = response?.reason || 'The proposal could not be applied with all locks intact.';
        refresh();
        return response;
      }
      appliedState = restore ? null : copy(getState());
      status = restore
        ? 'Starting dimensions restored.'
        : 'Selected dimensions applied. Other parameters and stock gauges are unchanged.';
      refresh();
      return response;
    }
    function applySelected() {
      return applyCandidate(selected());
    }
    function restore() {
      return applyCandidate(result?.baseline, true);
    }
    function report() {
      if (!result) return '';
      const c = selected(),
        base = result.baseline;
      const lines = [
        'RP stability optimizer — comparison',
        '',
        stale ? 'Historical result: design/analysis has changed.' : 'Result for the captured starting design.',
        result.message || '',
        '',
        'Goal: ' +
          (result.goal === 'target'
            ? 'Smallest sampled change reaching target'
            : 'Strongest sampled proposal within bounds'),
        'Target: ' +
          number(result.targetForceN) +
          ' N; weakest horizontal direction at ' +
          number(request.analysis.pushPercent) +
          '% of assembly height.',
        'Preserve baseline ideal tilt: ' + request.preserveTilt,
        'Stock sheet thicknesses, materials, logo, hardware and all nonselected parameters locked.',
        '',
        'Parameter | Starting mm | Selected mm | Allowed min/max mm',
      ];
      for (const v of result.variables || [])
        lines.push(
          (v.label || v.key) +
            ' | ' +
            number(base.state[v.key]) +
            ' | ' +
            number(c?.state[v.key]) +
            ' | ' +
            number(v.min) +
            ' / ' +
            number(v.max),
        );
      lines.push(
        '',
        'Weakest tip force N: ' + number(base?.objectiveN) + ' → ' + number(c?.objectiveN),
        'Ideal tilt degrees: ' +
          number(base?.metrics?.idealTiltDeg ?? base?.metrics?.tiltDeg) +
          ' → ' +
          number(c?.metrics?.idealTiltDeg ?? c?.metrics?.tiltDeg),
        'Mass g: ' + number(base?.metrics?.massG) + ' → ' + number(c?.metrics?.massG),
        'Combined change score: ' + number(c?.changeScore),
        'Selected meets target: ' + (!!c && c.objectiveN >= result.targetForceN - 1e-9),
        '',
        ...(result.notes || []),
        '',
        'Rigid-body statics only. No structural, joint-stiffness or impact certification. Friction can cause sliding before tipping.',
        '',
        JSON.stringify({ request, result, selectedId }, null, 2),
      );
      return lines.join('\n');
    }
    buildRows();
    for (const el of all('[data-opt-goal]'))
      el.addEventListener('click', () => updateSettings({ goal: el.dataset.optGoal }));
    for (const el of all('[data-opt-budget]'))
      el.addEventListener('click', () => updateSettings({ budget: Number(el.dataset.optBudget) }));
    for (const id of ['opt-change-range', 'opt-change-value'])
      if ($(id))
        $(id).addEventListener('change', () => {
          const n = numInput($(id));
          if (n !== null) updateSettings({ maxChangePercent: n, bounds: {} });
          else refresh();
        });
    if ($('opt-preserve-tilt'))
      $('opt-preserve-tilt').addEventListener('change', () =>
        updateSettings({ preserveTilt: $('opt-preserve-tilt').checked }),
      );
    if ($('opt-reset-bounds'))
      $('opt-reset-bounds').addEventListener('click', () => {
        status = 'Limits recentered on the current dimensions.';
        updateSettings({ bounds: {} });
      });
    if ($('opt-run')) $('opt-run').addEventListener('click', start);
    if ($('opt-stop')) $('opt-stop').addEventListener('click', cancel);
    if ($('opt-proposal-range'))
      $('opt-proposal-range').addEventListener('input', () => {
        const c = result?.frontier?.[Number($('opt-proposal-range').value)];
        if (c) choose(c.id);
      });
    if ($('opt-apply')) $('opt-apply').addEventListener('click', applySelected);
    if ($('opt-restore')) $('opt-restore').addEventListener('click', restore);
    if ($('opt-export'))
      $('opt-export').addEventListener('click', () => {
        if (onReport) onReport(report());
      });
    refresh();
    return {
      refresh,
      start,
      cancel,
      choose,
      applySelected,
      restore,
      report,
      getResult: () => (result ? copy(result) : null),
      getSelected: () => (selected() ? copy(selected()) : null),
      getStatus: () => ({ busy, stale, applied: !!appliedState, mode: run?.mode || null, status }),
      getRequest: () => (request ? copy(request) : null),
    };
  }
  global.OptimizerPanel = {
    create,
    normalizeSettings,
    physicalState,
    signature,
    defaults: copy(DEFAULTS),
    keys: KEYS.slice(),
  };
})(typeof window !== 'undefined' ? window : globalThis);
