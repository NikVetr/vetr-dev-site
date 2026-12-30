/* Exact, read-only candidate evaluator for the RP stability search.
   Search variables are deliberately limited to the base envelope, exposed
   post height and optional concealed rail height. Stock gauges, logo geometry,
   hardware and material choices are never silently changed to make a fit. */
(function (global) {
  'use strict';
  const ALLOWED = ['baseDepth', 'baseWidth', 'stem', 'railHeight'],
    EPS = 1e-6,
    TILT_EPS = 1e-5;
  const copy = (x) =>
    Array.isArray(x)
      ? x.map(copy)
      : x && typeof x === 'object'
        ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, copy(v)]))
        : x;
  const equal = (a, b) => {
    if (Object.is(a, b)) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b))
      return false;
    const ak = Object.keys(a).sort(),
      bk = Object.keys(b).sort();
    return ak.length === bk.length && ak.every((k, i) => k === bk[i] && equal(a[k], b[k]));
  };
  const clock = () => (global.performance?.now ? global.performance.now() : Date.now());
  const human = (k) =>
    ({
      baseDepth: 'Base depth',
      baseWidth: 'Base width',
      stem: 'Exposed post height',
      railHeight: 'Concealed rail height',
      width: 'Logo width',
      baseWood: 'Lower base thickness',
      upperWood: 'Upper base thickness',
      wood: 'Front wood thickness',
      backWood: 'Back wood thickness',
      metal: 'Metal sheet thickness',
    })[k] || k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
  const format = (x) => (Number.isFinite(x) ? String(Math.round(x * 10000) / 10000) : String(x));
  const fail = (code, reason, details = {}) => ({
    valid: false,
    objectiveN: null,
    tipForceN: null,
    tiltDeg: null,
    idealTiltDeg: null,
    massG: null,
    center: null,
    code,
    reason,
    reasons: [reason],
    constraintNotes: [reason],
    warnings: [],
    method: 'exact-model',
    ...details,
  });
  function limitsFor(s) {
    const result = copy(global.LogoModel.controlLimits(s));
    if (s.baseScrews !== false && global.BaseHardware) {
      for (const [k, v] of Object.entries(global.BaseHardware.controlLimits(s))) {
        const old = result[k];
        result[k] = old ? { min: Math.max(old.min, v.min), max: Math.min(old.max, v.max) } : copy(v);
      }
    }
    return result;
  }
  function parameterIssues(s) {
    let limits;
    try {
      limits = limitsFor(s);
    } catch (error) {
      return ['The current parameter limits could not be evaluated: ' + error.message];
    }
    const ignored = new Set(['explode', 'grain', 'keyWidth']);
    if (s.matchFaces) ignored.add('backWood');
    if (s.matchBase) ignored.add('upperWood');
    if (s.matchPost) ignored.add('postWidth');
    if (s.wordmark === false) {
      ignored.add('textHeight');
      ignored.add('textInset');
    }
    const issues = [];
    for (const [key, bound] of Object.entries(limits)) {
      if (ignored.has(key) || s[key] === undefined) continue;
      if (typeof s[key] !== 'number' || !Number.isFinite(s[key])) {
        issues.push(human(key) + ' must be finite.');
        continue;
      }
      if (s[key] < bound.min - EPS)
        issues.push(human(key) + ' is below its current fit limit (' + format(bound.min) + ' mm).');
      if (s[key] > bound.max + EPS)
        issues.push(human(key) + ' exceeds its current fit limit (' + format(bound.max) + ' mm).');
    }
    if (s.baseScrews !== false && s.screwPairs !== undefined && !Number.isInteger(s.screwPairs))
      issues.push('The number of screw pairs must be an integer.');
    return issues;
  }
  // Match the text placement used by app.js. Canvas measurements are supplied
  // by the UI before moving the search into a Worker; there is no guessed font
  // width in this module. Factor reverses any baseline display fitting.
  function engravingCheck(s, metrics) {
    if (s.wordmark === false) return { enabled: false, valid: true, outsideArea: 0 };
    const width = Number(metrics?.width ?? metrics?.w),
      depth = Number(metrics?.depth ?? metrics?.height ?? metrics?.h),
      oldFactor = Number(metrics?.factor ?? 1);
    if (!(width > 0) || !(depth > 0) || !(oldFactor > 0) || ![width, depth, oldFactor].every(Number.isFinite))
      return {
        enabled: true,
        valid: false,
        outsideArea: null,
        reason: 'Measured engraving dimensions are unavailable. Rebuild the preview before optimizing.',
      };
    const nominalWidth = width / oldFactor,
      nominalDepth = depth / oldFactor,
      z1 = s.baseDepth / 2 - s.textInset,
      margin = 7;
    let half = s.baseWidth / 2;
    if (s.baseShape === 'oval') half *= Math.sqrt(Math.max(0.01, 1 - Math.pow(Math.max(0, z1) / (s.baseDepth / 2), 2)));
    if (s.baseShape === 'chamfered') {
      const c = Math.min(9, s.baseDepth / 5);
      half -= Math.max(0, z1 - (s.baseDepth / 2 - c));
    }
    if (s.baseShape === 'rounded' && z1 > s.baseDepth / 2 - 7) {
      const y = z1 - (s.baseDepth / 2 - 7);
      half = s.baseWidth / 2 - 7 + Math.sqrt(Math.max(0, 49 - y * y));
    }
    const available = Math.max(10, 2 * half - 2 * margin),
      factor = Math.min(1, available / nominalWidth),
      w = nominalWidth * factor,
      h = nominalDepth * factor;
    const x0 = s.textCorner === 'right' ? half - margin - w : s.textCorner === 'left' ? -half + margin : -w / 2,
      x1 = x0 + w,
      z0 = z1 - h;
    const footprint = [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ],
      outsideArea = global.Solid2D.region([footprint], [global.LogoModel.baseOutline(s)]).area;
    const throughSlotArea = Math.max(
        0,
        global.Solid2D.region([footprint]).area -
          global.Solid2D.region([footprint], global.LogoModel.baseHardwareContext(s).stemSlots).area,
      ),
      valid = outsideArea < 1e-5 && throughSlotArea < 1e-5;
    return {
      enabled: true,
      valid,
      outsideArea,
      throughSlotArea,
      width: w,
      depth: h,
      factor,
      footprint,
      reason:
        outsideArea >= 1e-5
          ? 'The engraving footprint would extend outside the base.'
          : throughSlotArea >= 1e-5
            ? 'The engraving footprint would cross an upper-base through-slot.'
            : null,
    };
  }
  function create(config = {}) {
    if (!global.LogoModel || !global.MassProperties || !global.Solid2D)
      throw new Error('OptimizerEvaluator needs LogoModel, Solid2D and MassProperties.');
    if (!config.baseline || typeof config.baseline !== 'object') throw new Error('A baseline state is required.');
    const baselineState = copy(config.baseline),
      analysis = copy(config.analysis || {}),
      engraving = copy(config.engraving || null),
      preserveTilt = config.preserveTilt !== false;
    const requested = config.variableKeys ||
      config.variables?.map((v) => (typeof v === 'string' ? v : v.key)) || ['baseDepth', 'baseWidth', 'stem'];
    const variableKeys = [...new Set(requested)],
      variableSet = new Set(variableKeys);
    if (variableKeys.some((k) => !ALLOWED.includes(k)))
      throw new Error('The evaluator only permits baseDepth, baseWidth, stem and optional railHeight to change.');
    const pushPercent = analysis.pushPercent === undefined ? 100 : Number(analysis.pushPercent),
      cache = new Map();
    const stats = { evaluations: 0, builds: 0, cacheHits: 0, rejected: 0, buildMs: 0, totalMs: 0 };
    let baselineResult = null,
      reference = null;
    const lockIssue = (s) => {
      if (!s || typeof s !== 'object') return 'A candidate state is required.';
      const keys = new Set([...Object.keys(baselineState), ...Object.keys(s)]);
      for (const k of keys)
        if (!variableSet.has(k) && !equal(s[k], baselineState[k]))
          return human(k) + ' is locked and cannot change during this search.';
      for (const k of variableKeys)
        if (typeof s[k] !== 'number' || !Number.isFinite(s[k])) return human(k) + ' must be a finite number.';
      return null;
    };
    const cacheKey = (s) => JSON.stringify(variableKeys.map((k) => s[k]));
    function run(s, { fresh = false, initial = false } = {}) {
      const started = clock();
      stats.evaluations++;
      const finish = (value) => {
        stats.totalMs += clock() - started;
        if (!value.valid) stats.rejected++;
        return copy(value);
      };
      const locked = lockIssue(s);
      if (locked) return finish(fail('locked-parameter', locked));
      if (s.logo === 'motrpac')
        return finish(
          fail(
            'unsupported-model',
            'MoTrPAC is intended to lie flat or hang on a wall. Freestanding stability optimization applies only to the RP sculpture.',
          ),
        );
      if (s.logo !== 'rp')
        return finish(fail('unsupported-model', 'Choose the RP sculpture before optimizing freestanding stability.'));
      if (!(pushPercent > 0 && pushPercent <= 100 && Number.isFinite(pushPercent)))
        return finish(
          fail('invalid-analysis', 'Push height must be greater than 0% and at most 100% of the assembled height.'),
        );
      if (!initial && baselineResult && !baselineResult.valid)
        return finish(
          fail('invalid-baseline', 'Resolve the starting design before optimizing: ' + baselineResult.reason),
        );
      const key = cacheKey(s);
      if (!fresh && cache.has(key)) {
        stats.cacheHits++;
        return finish(cache.get(key));
      }
      const early = parameterIssues(s);
      if (early.length) {
        const result = fail('parameter-fit', early[0], { reasons: early, constraintNotes: early });
        cache.set(key, result);
        return finish(result);
      }
      let scene;
      try {
        const buildStart = clock();
        stats.builds++;
        // Only display state is overridden for evaluation; the user's candidate is
        // never changed. Mass geometry is canonical even when saved in pockets view.
        scene = global.LogoModel.build({
          ...s,
          view: 'assembled',
          explode: 0,
          showMetal: true,
          showFront: true,
          showBack: true,
          showBase: true,
        });
        stats.buildMs += clock() - buildStart;
      } catch (error) {
        const result = fail('geometry-fit', error.message);
        cache.set(key, result);
        return finish(result);
      }
      const geometry = scene.massGeometry,
        balance = global.MassProperties.estimate(geometry, analysis.densityOverrides || {});
      const pushHeightMm = (Number(geometry?.assembledHeightMm) * pushPercent) / 100;
      const friction = analysis.frictionEnabled ? Number(analysis.frictionCoefficient) : null;
      const stability = global.MassProperties.stability(balance, { pushHeightMm, angleDeg: 0, friction });
      const text = engravingCheck(s, engraving),
        issues = [],
        notes = [],
        hw = scene.info?.baseHardware,
        edge = scene.edgeClearance || [];
      if (!geometry || geometry.valid === false || !balance.valid)
        issues.push(
          'The exact assembled geometry does not have a valid complete mass estimate. Resolve its geometry or hardware warnings.',
        );
      if (!stability.valid || !(stability.weakest?.tipForceN > 0))
        issues.push('A positive tipping margin on a valid support footprint is required.');
      if (!text.valid) issues.push(text.reason);
      if (hw?.massGeometryValid === false)
        issues.push('A screw, countersink or insert bore extends beyond its available depth.');
      if (hw?.clearanceStatus === 'intersection')
        issues.push('A fastener intersects an opening or the actual outside edge of the base.');
      // Low warning margins may already exist in a user's design. Do not pretend
      // they disappear, and do not worsen them. An initially clear design must
      // retain the configured wood warning allowance and 2 mm hardware allowance.
      const warningMm = Number.isFinite(s.edgeWarn) && s.edgeWarn >= 0 ? s.edgeWarn : 2;
      for (const item of edge) {
        const before = reference?.edge.find((p) => p.part === item.part),
          floor = Math.min(
            warningMm,
            Number.isFinite(before?.minimum)
              ? before.minimum
              : Number.isFinite(item.minimum)
                ? item.minimum
                : warningMm,
          );
        if (Number.isFinite(item.minimum) && item.minimum < floor - EPS)
          issues.push(
            item.label +
              ' would leave only ' +
              format(item.minimum) +
              ' mm beside a pocket; at least ' +
              format(floor) +
              ' mm is required for this search.',
          );
        if ((item.breakouts?.length || 0) > (before?.breakouts || 0))
          issues.push(item.label + ' would add an unintended pocket opening at its outer edge.');
        if (Number.isFinite(item.minimum) && item.minimum < warningMm - EPS)
          notes.push(
            item.label +
              ' already has a pocket margin below the selected ' +
              format(warningMm) +
              ' mm warning threshold; the search may not reduce it.',
          );
      }
      const hardwareFloors = {
        minimumOuterMargin: 2,
        minimumEntrySlotMargin: 2,
        minimumRailPocketMargin: 2,
        minimumFastenerGap: 2,
        insertCover: 1.5,
        screwEndClearance: 0.3,
      };
      if (hw) hardwareFloors.screwEngagement = Math.min(3, s.insertLength * 0.5);
      for (const [k, wanted] of Object.entries(hardwareFloors))
        if (Number.isFinite(hw?.[k])) {
          const start = reference?.hardware?.[k],
            floor = Math.max(0, Math.min(wanted, Number.isFinite(start) ? start : hw[k]));
          if (hw[k] < -EPS || hw[k] < floor - EPS)
            issues.push(human(k) + ' would fall below its permitted ' + format(floor) + ' mm margin.');
          if (hw[k] < wanted - EPS)
            notes.push(human(k) + ' remains below the nominal ' + format(wanted) + ' mm recommendation.');
        }
      const shellFloors = { remainingFace: 2, baseRemaining: 2 };
      for (const [k, wanted] of Object.entries(shellFloors))
        if (Number.isFinite(scene.info?.[k])) {
          const start = reference?.info?.[k],
            floor = Math.min(wanted, Number.isFinite(start) ? start : scene.info[k]);
          if (scene.info[k] < floor - EPS) issues.push(human(k) + ' would fall below ' + format(floor) + ' mm.');
          if (scene.info[k] < wanted - EPS) notes.push(human(k) + ' remains below the 2 mm wood-cover recommendation.');
        }
      if (
        preserveTilt &&
        !initial &&
        Number.isFinite(baselineResult?.idealTiltDeg) &&
        (!Number.isFinite(stability.idealTiltDeg) || stability.idealTiltDeg < baselineResult.idealTiltDeg - TILT_EPS)
      )
        issues.push(
          'The ideal static tilt margin would fall below the starting design (' +
            format(baselineResult.idealTiltDeg) +
            ' degrees).',
        );
      const unique = [...new Set(issues)],
        result = {
          valid: unique.length === 0,
          objectiveN: stability.weakest?.tipForceN ?? null,
          tipForceN: stability.weakest?.tipForceN ?? null,
          tiltDeg: stability.idealTiltDeg,
          idealTiltDeg: stability.idealTiltDeg,
          massG: balance.massG,
          center: balance.center?.slice() || null,
          assembledHeightMm: geometry?.assembledHeightMm ?? null,
          pushHeightMm,
          pushPercent,
          minWoodMm: scene.info?.minEdgeWood ?? null,
          supportMarginMm: balance.minEdgeMm,
          slidingForceN: stability.slidingForceN,
          firstMotion: stability.firstMotion,
          hardware: hw ? copy(hw) : null,
          engraving: text,
          edgeMargins: edge.map((p) => ({
            part: p.part,
            label: p.label,
            minimum: p.minimum,
            breakouts: p.breakouts?.length || 0,
          })),
          coverMargins: {
            remainingFace: scene.info?.remainingFace ?? null,
            baseRemaining: scene.info?.baseRemaining ?? null,
          },
          code: unique.length ? 'manufacturing-or-stability' : null,
          reason: unique[0] || null,
          reasons: unique,
          constraintNotes: [...new Set(notes)],
          warnings: [...new Set(scene.warnings || [])],
          method: 'exact-model',
        };
      if (initial)
        reference = { edge: result.edgeMargins, hardware: hw ? copy(hw) : null, info: copy(scene.info || {}) };
      cache.set(key, copy(result));
      return finish(result);
    }
    baselineResult = run(baselineState, { initial: true });
    return {
      evaluate: (state) => run(state),
      verify: (state) => run(state, { fresh: true }),
      baseline: copy(baselineResult),
      baselineResult: copy(baselineResult),
      baselineState: copy(baselineState),
      variableKeys: variableKeys.slice(),
      preserveTilt,
      stats,
      limits: (state) => limitsFor(state || baselineState),
      clearCache: () => {
        cache.clear();
        cache.set(cacheKey(baselineState), copy(baselineResult));
      },
    };
  }
  global.OptimizerEvaluator = { create, allowedVariables: ALLOWED.slice(), engravingCheck, version: '1.0.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.OptimizerEvaluator;
})(typeof window === 'undefined' ? globalThis : window);

/* Bounded, deterministic design search. Candidates are proposals, never applied. */
(function (global) {
  'use strict';
  const EPS = 1e-9,
    KEYS = Object.freeze(['baseDepth', 'baseWidth', 'stem', 'railHeight']);
  const LABELS = Object.freeze({
    baseDepth: 'Base depth',
    baseWidth: 'Base width',
    stem: 'Exposed post height',
    railHeight: 'Concealed rail height',
  });
  const NATURAL = Object.freeze({ baseDepth: 2, baseWidth: 2, stem: 0, railHeight: 0.3 });
  const clone = (v) =>
    Array.isArray(v)
      ? v.map(clone)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)]))
        : v;
  function equal(a, b) {
    if (Object.is(a, b)) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b))
      return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]));
  }
  const now = () => global.performance?.now?.() ?? Date.now();
  function defaultVariables(baseline, options = {}) {
    const keys = options.keys ?? ['baseDepth', 'baseWidth', 'stem'],
      percent = options.maxChangePercent ?? 30;
    if (!Number.isFinite(percent) || percent < 0)
      throw new Error('Maximum dimension change must be a finite nonnegative percentage.');
    return keys.map((key) => {
      if (!KEYS.includes(key)) throw new Error('This parameter is locked: ' + key);
      const value = baseline?.[key];
      if (!Number.isFinite(value)) throw new Error('Missing baseline dimension: ' + key);
      const scale = Math.max(Math.abs(value), 10),
        delta = (scale * percent) / 100;
      return {
        key,
        label: LABELS[key],
        min: Math.max(NATURAL[key], value - delta),
        max: value + delta,
        scale,
        step: 0.1,
      };
    });
  }
  function normalizeVariables(baseline, raw) {
    if (!Array.isArray(raw)) throw new Error('Choose a list of unlocked dimensions.');
    const seen = new Set();
    return raw.map((v) => {
      if (!v || !KEYS.includes(v.key))
        throw new Error(
          'Only base width, base depth, post height and rail height can be searched. Sheet thicknesses and all other parameters stay locked.',
        );
      if (seen.has(v.key)) throw new Error('Duplicate search dimension: ' + v.key);
      seen.add(v.key);
      const value = baseline[v.key],
        scale = v.scale ?? Math.max(Math.abs(value), 10),
        step = v.step ?? 0.1;
      if (
        ![value, v.min, v.max, scale, step].every(Number.isFinite) ||
        scale <= 0 ||
        step <= 0 ||
        v.min > v.max ||
        v.min < NATURAL[v.key] - EPS
      )
        throw new Error('Invalid bounds or scale for ' + v.key + '.');
      if (value < v.min - EPS || value > v.max + EPS)
        throw new Error('The search bounds must include the current ' + (LABELS[v.key] || v.key).toLowerCase() + '.');
      return { key: v.key, label: v.label || LABELS[v.key], min: v.min, max: v.max, scale, step, baseline: value };
    });
  }
  function scoreChange(state, baseline, variables) {
    return (
      100 *
      Math.sqrt(
        variables.reduce(
          (sum, v) =>
            sum + ((state[v.key] - baseline[v.key]) / (v.scale ?? Math.max(Math.abs(baseline[v.key]), 10))) ** 2,
          0,
        ),
      )
    );
  }
  function rounded(value, v) {
    if (Math.abs(value - v.baseline) <= EPS) return v.baseline;
    const low = Math.ceil((v.min - EPS) / v.step),
      high = Math.floor((v.max + EPS) / v.step);
    if (low > high) return v.baseline;
    const units = Math.max(low, Math.min(high, Math.round(value / v.step))),
      out = Number((units * v.step).toPrecision(13));
    return out >= v.min && out <= v.max ? out : v.baseline;
  }
  function paretoFrontier(candidates) {
    const ordered = candidates
      .filter((c) => c?.valid && Number.isFinite(c.objectiveN) && Number.isFinite(c.changeScore))
      .slice()
      .sort((a, b) => a.changeScore - b.changeScore || b.objectiveN - a.objectiveN);
    const result = [];
    let best = -Infinity;
    for (const c of ordered) {
      if (c.objectiveN > best + EPS) {
        result.push(c);
        best = c.objectiveN;
      }
    }
    return result;
  }
  function strongestCandidate(candidates) {
    return candidates
      .filter((c) => c?.valid)
      .reduce(
        (best, c) =>
          !best ||
          c.objectiveN > best.objectiveN + EPS ||
          (Math.abs(c.objectiveN - best.objectiveN) <= EPS && c.changeScore < best.changeScore)
            ? c
            : best,
        null,
      );
  }
  function targetCandidate(candidates, target) {
    return (
      candidates
        .filter((c) => c?.valid && c.objectiveN >= target - EPS)
        .sort((a, b) => a.changeScore - b.changeScore || b.objectiveN - a.objectiveN)[0] || null
    );
  }
  function balancedCandidate(frontier, baseline) {
    if (!frontier.length) return null;
    const best = strongestCandidate(frontier),
      gain = best.objectiveN - (baseline?.objectiveN ?? frontier[0].objectiveN),
      maxChange = best.changeScore;
    if (!(gain > EPS && maxChange > EPS)) return baseline?.valid ? baseline : best;
    return frontier.reduce((acc, c) => {
      const distance = Math.hypot(c.changeScore / maxChange, (best.objectiveN - c.objectiveN) / gain);
      return !acc ||
        distance < acc.distance - EPS ||
        (Math.abs(distance - acc.distance) <= EPS && c.changeScore < acc.c.changeScore)
        ? { c, distance }
        : acc;
    }, null).c;
  }
  function radicalInverse(index, base) {
    let factor = 1 / base,
      value = 0;
    while (index > 0) {
      value += (index % base) * factor;
      index = Math.floor(index / base);
      factor /= base;
    }
    return value;
  }
  async function search(options = {}) {
    const baseline = clone(options.baseline),
      evaluate = options.evaluate;
    if (!baseline || typeof baseline !== 'object' || (baseline.logo && baseline.logo !== 'rp'))
      throw new Error('Stability optimization applies to the freestanding RP sculpture.');
    if (typeof evaluate !== 'function') throw new Error('A physical design evaluator is required.');
    const variables = normalizeVariables(baseline, options.variables ?? defaultVariables(baseline, options)),
      goal = options.goal ?? 'target',
      target = options.targetForceN ?? 2;
    if (!['target', 'maximize'].includes(goal)) throw new Error('Choose the target or maximize search goal.');
    if (!Number.isFinite(target) || target <= 0) throw new Error('The target force must be positive and finite.');
    const rawBudget = options.budget ?? 80;
    if (!Number.isFinite(rawBudget) || rawBudget < 1)
      throw new Error('The evaluation budget must be a positive number.');
    const budget = Math.min(2000, Math.floor(rawBudget)),
      started = now(),
      evaluated = [],
      cache = new Map(),
      invalidReasons = {},
      stats = { evaluations: 0, feasible: 0, invalid: 0, cached: 0, yields: 0, elapsedMs: 0 };
    /** @type {Awaited<ReturnType<typeof visit>> | null} */
    let baselineCandidate = null,
      cancelled = false,
      phase = 'baseline';
    const stopped = () => {
      if (options.signal?.aborted || options.isCancelled?.()) cancelled = true;
      return cancelled || stats.evaluations >= budget;
    };
    const wait =
      typeof options.yieldControl === 'function'
        ? options.yieldControl
        : () => new Promise((resolve) => global.setTimeout(resolve, 0));
    const snapshot = () => {
      const frontier = paretoFrontier(evaluated),
        best = strongestCandidate(frontier),
        hit = targetCandidate(frontier, target);
      return {
        phase,
        ...stats,
        budget,
        bestObjectiveN: best?.objectiveN ?? null,
        bestForceN: best?.objectiveN ?? null,
        targetReached: !!hit,
        leastChangeToTargetScore: hit?.changeScore ?? null,
        frontierSize: frontier.length,
        cancelled,
        elapsedMs: now() - started,
      };
    };
    function buildState(vector) {
      const s = clone(baseline);
      variables.forEach((v, i) => {
        s[v.key] = rounded(vector[i], v);
      });
      return s;
    }
    function candidateKey(state) {
      return variables.map((v) => String(state[v.key])).join('|');
    }
    async function visit(vector, { exactBaseline = false } = {}) {
      if (stopped()) return null;
      const state = exactBaseline ? clone(baseline) : buildState(vector),
        key = candidateKey(state);
      if (cache.has(key)) {
        stats.cached++;
        return cache.get(key);
      }
      await wait();
      stats.yields++;
      if (stopped()) return null;
      const argument = clone(state);
      let metrics;
      try {
        metrics = await evaluate(argument);
      } catch (error) {
        if (error?.name === 'AbortError') {
          cancelled = true;
          return null;
        }
        metrics = { valid: false, reason: error?.message || 'The candidate could not be evaluated.' };
      }
      if (!equal(argument, state))
        metrics = {
          valid: false,
          reason: 'The evaluator changed a candidate parameter; this proposal was rejected to preserve hard locks.',
        };
      const objective = metrics?.objectiveN ?? metrics?.tipForceN,
        valid = metrics?.valid === true && Number.isFinite(objective) && objective >= 0;
      const changes = variables
        .filter((v) => !Object.is(state[v.key], baseline[v.key]))
        .map((v) => ({
          key: v.key,
          label: v.label,
          before: baseline[v.key],
          after: state[v.key],
          delta: state[v.key] - baseline[v.key],
          normalizedPercent: (100 * (state[v.key] - baseline[v.key])) / v.scale,
        }));
      const c = {
        id: 'candidate-' + String(stats.evaluations).padStart(3, '0'),
        state,
        valid,
        metrics: clone(metrics || {}),
        objectiveN: valid ? objective : null,
        changeScore: scoreChange(state, baseline, variables),
        changes,
      };
      stats.evaluations++;
      if (valid) stats.feasible++;
      else {
        stats.invalid++;
        const reason = metrics?.reason || 'No finite valid stability estimate.';
        invalidReasons[reason] = (invalidReasons[reason] || 0) + 1;
      }
      evaluated.push(c);
      cache.set(key, c);
      if (exactBaseline) baselineCandidate = c;
      if (typeof options.onProgress === 'function') options.onProgress(snapshot());
      return c;
    }
    const origin = variables.map((v) => v.baseline),
      vector = (c) => variables.map((v) => c.state[v.key]);
    function finish(status, message) {
      stats.elapsedMs = now() - started;
      const frontier = paretoFrontier(evaluated),
        strongest = strongestCandidate(frontier),
        leastChangeToTarget = targetCandidate(frontier, target),
        balanced = balancedCandidate(frontier, baselineCandidate);
      const recommended = goal === 'target' ? leastChangeToTarget || strongest : strongest;
      return {
        status,
        message,
        cancelled,
        goal,
        targetForceN: target,
        targetReached: !!leastChangeToTarget,
        budget,
        variables: clone(variables),
        baseline: baselineCandidate,
        frontier,
        recommendations: { leastChangeToTarget, balanced, strongest },
        recommended,
        selected: recommended,
        stats: { ...stats },
        invalidReasons: { ...invalidReasons },
        method: 'Deterministic bounded sampling, target-bracket refinement and multiscale pattern search.',
        notes: [
          'Candidates are the best found within the sampled bounds and evaluation budget; no global optimum is guaranteed.',
          'Only explicitly unlocked dimensions may change. Sheet thicknesses, materials, logo dimensions, fit allowances and all other state fields remain fixed.',
          'Change score = 100 × square root of the sum of squared parameter changes divided by their fixed baseline scales. Each default scale is max(abs(starting dimension), 10 mm).',
          'Changed dimensions are rounded to the configured fabrication step, normally 0.1 mm. Unchanged starting values retain their exact precision.',
          'The balanced proposal is closest to the ideal low-change/high-force corner after normalizing the sampled frontier.',
          'All forces use the same analysis assumptions supplied to the evaluator; changing display settings cannot improve a candidate score.',
        ],
      };
    }
    await visit(origin, { exactBaseline: true });
    if (cancelled)
      return finish('cancelled', 'Search cancelled before completion. Any completed proposals remain available.');
    if (!baselineCandidate?.valid)
      return finish(
        'invalid-baseline',
        'The starting design is not physically valid under the chosen checks. Resolve its reported constraints before optimizing.',
      );
    if (goal === 'target' && baselineCandidate.objectiveN >= target - EPS)
      return finish(
        'already-meets-target',
        'The starting design already meets the target. Keeping it unchanged has the smallest possible divergence.',
      );
    if (!variables.length || variables.every((v) => Math.abs(v.max - v.min) <= EPS))
      return finish('no-variables', 'No dimensions are unlocked with a nonzero search range.');
    // First sample each axis, then coupled bounds, then a reproducible interior set.
    phase = 'sampling';
    for (let i = 0; i < variables.length && !stopped(); i++)
      for (const factor of [-1, 1, -0.5, 0.5]) {
        const v = variables[i],
          x = origin.slice();
        x[i] = v.baseline + (factor < 0 ? v.baseline - v.min : v.max - v.baseline) * factor;
        await visit(x);
        if (stopped()) break;
      }
    if (!stopped()) {
      const combined = origin.slice();
      variables.forEach((v, i) => {
        const best = strongestCandidate(
          evaluated.filter((c) => c.valid && c.changes.length === 1 && c.changes[0].key === v.key),
        );
        if (best && best.objectiveN > baselineCandidate.objectiveN + EPS) combined[i] = best.state[v.key];
      });
      await visit(combined);
    }
    const cornerCount = 2 ** variables.length;
    for (let mask = 0; mask < cornerCount && !stopped(); mask++)
      await visit(variables.map((v, i) => ((mask >> i) & 1 ? v.max : v.min)));
    const primes = [2, 3, 5, 7],
      interior = Math.min(12, Math.floor(budget / 8));
    for (let n = 1; n <= interior && !stopped(); n++)
      await visit(variables.map((v, i) => v.min + (v.max - v.min) * radicalInverse(n, primes[i])));
    // Trace the strongest sampled direction back toward the starting design. This
    // records useful smaller edits before spending evaluations on fine search.
    phase = 'tradeoffs';
    let strongest = strongestCandidate(evaluated);
    if (strongest && strongest.changeScore > EPS) {
      const end = vector(strongest);
      for (const fraction of [0.25, 0.5, 0.75]) {
        if (stopped()) break;
        await visit(origin.map((a, i) => a + (end[i] - a) * fraction));
      }
    }
    // A valid upper bracket is retained throughout. Nonmonotonic or disconnected
    // feasible regions may have other crossings; these are proposals, not a proof.
    if (goal === 'target' && !stopped()) {
      phase = 'target-refinement';
      const brackets = paretoFrontier(evaluated)
          .filter((c) => c.objectiveN >= target - EPS)
          .slice(0, 3),
        perRay = Math.max(
          0,
          Math.min(8, Math.floor(((budget - stats.evaluations) * 0.45) / Math.max(1, brackets.length))),
        );
      for (const anchor of brackets) {
        let lo = 0,
          hi = 1,
          lastKey = null;
        const end = vector(anchor);
        for (let j = 0; j < perRay && !stopped(); j++) {
          const fraction = (lo + hi) / 2,
            x = origin.map((a, i) => a + (end[i] - a) * fraction),
            key = candidateKey(buildState(x));
          if (key === lastKey) break;
          lastKey = key;
          const c = await visit(x);
          if (c?.valid && c.objectiveN >= target - EPS) hi = fraction;
          else lo = fraction;
        }
      }
    }
    // Improve both force and the smaller-change alternatives. Fixed finite levels
    // prevent rounding/cache hits from causing an endless refinement loop.
    phase = 'local-refinement';
    // Once a crossing exists, reserve a few exact evaluations to trim overshoot
    // from the eventual recommendation instead of exhausting all work on force.
    const localStopped = () =>
      stopped() ||
      (goal === 'target' && stats.evaluations >= Math.max(1, budget - 8) && !!targetCandidate(evaluated, target));
    for (const fraction of [0.25, 0.125, 0.0625, 0.03125, 0.015625, 0.0078125]) {
      if (localStopped()) break;
      const front = paretoFrontier(evaluated),
        anchors = [
          strongestCandidate(front),
          targetCandidate(front, target),
          balancedCandidate(front, baselineCandidate),
        ].filter((c, i, a) => c && a.findIndex((p) => p?.id === c.id) === i);
      for (const seed of anchors) {
        if (localStopped()) break;
        let anchor = seed;
        for (let i = 0; i < variables.length && !localStopped(); i++)
          for (const sign of [-1, 1]) {
            if (localStopped()) break;
            const v = variables[i],
              x = vector(anchor);
            x[i] += sign * (v.max - v.min) * fraction;
            if (x[i] < v.min - EPS || x[i] > v.max + EPS) continue;
            const c = await visit(x);
            if (!c?.valid) continue;
            if (seed.id === anchors[0]?.id) {
              if (
                c.objectiveN > anchor.objectiveN + EPS ||
                (Math.abs(c.objectiveN - anchor.objectiveN) <= EPS && c.changeScore < anchor.changeScore - EPS)
              )
                anchor = c;
            } else if (
              c.objectiveN >= target - EPS &&
              (anchor.objectiveN < target - EPS || c.changeScore < anchor.changeScore - EPS)
            )
              anchor = c;
            if (localStopped()) break;
          }
      }
    }
    // Use remaining budget to tighten the best target crossing after local moves.
    if (goal === 'target' && !stopped()) {
      phase = 'final-target-refinement';
      const hit = targetCandidate(evaluated, target);
      if (hit && hit.changeScore > EPS) {
        let lo = 0,
          hi = 1,
          lastKey = null;
        const end = vector(hit);
        for (let j = 0; j < 12 && !stopped(); j++) {
          const f = (lo + hi) / 2,
            x = origin.map((a, i) => a + (end[i] - a) * f),
            key = candidateKey(buildState(x));
          if (key === lastKey) break;
          lastKey = key;
          const c = await visit(x);
          if (c?.valid && c.objectiveN >= target - EPS) hi = f;
          else lo = f;
        }
      }
    }
    if (options.signal?.aborted || options.isCancelled?.()) cancelled = true;
    const targetReached = !!targetCandidate(evaluated, target),
      best = strongestCandidate(evaluated);
    if (cancelled)
      return finish(
        'cancelled',
        'Search cancelled. Completed feasible proposals remain available; the search is incomplete.',
      );
    if (goal === 'target')
      return finish(
        targetReached ? 'target-found' : 'target-not-found',
        targetReached
          ? 'Found a design reaching the target; the recommendation has the least change among the evaluated feasible designs.'
          : 'The target was not reached within the searched bounds and evaluation budget. The strongest feasible proposal found is shown.',
      );
    return finish(
      best?.objectiveN > baselineCandidate.objectiveN + EPS ? 'improved' : 'no-improvement',
      best?.objectiveN > baselineCandidate.objectiveN + EPS
        ? 'Search complete. The strongest feasible proposal found is shown.'
        : 'No feasible improvement was found within these search bounds and evaluation budget.',
    );
  }
  global.StabilityOptimizer = {
    search,
    defaultVariables,
    normalizeVariables,
    scoreChange,
    paretoFrontier,
    keys: KEYS,
    labels: LABELS,
  };
})(typeof window === 'undefined' ? globalThis : window);

/* Exact, isolated optimizer job shared by a worker and the cooperative fallback. */
(function (global) {
  'use strict';
  const copy = (v) =>
    Array.isArray(v)
      ? v.map(copy)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]))
        : v;
  const yieldControl = () => new Promise((resolve) => global.setTimeout(resolve, 0));
  const zeroStats = () => ({ evaluations: 0, feasible: 0, invalid: 0, cached: 0, yields: 0, elapsedMs: 0 });
  function snapshotFor(request) {
    const analysis = copy(request.analysis || {});
    if (analysis.pushPercent === undefined) analysis.pushPercent = 100;
    return {
      ...analysis,
      engraving: copy(request.engraving || null),
      preserveTilt: request.preserveTilt !== false,
      variableKeys: (request.variables || []).map((v) => v.key),
      objective: 'weakest-tip-force',
      pushHeightConvention: "The same percentage of each candidate's assembled height.",
      evaluator: 'exact-model',
    };
  }
  // Used only if cancellation happens before work starts, or if a worker cannot
  // return its completed proposals. Never manufacture a candidate from progress.
  function cancelledResult(
    request = {},
    progress = null,
    message = 'Search cancelled before any proposals were evaluated.',
  ) {
    const stats = zeroStats();
    for (const k of Object.keys(stats)) if (Number.isFinite(progress?.[k])) stats[k] = progress[k];
    return {
      status: 'cancelled',
      message,
      cancelled: true,
      goal: request.goal || 'target',
      targetForceN: request.targetForceN ?? 2,
      targetReached: false,
      budget: request.budget ?? 80,
      variables: copy(request.variables || []),
      baseline: null,
      frontier: [],
      recommendations: { leastChangeToTarget: null, balanced: null, strongest: null },
      recommended: null,
      selected: null,
      stats,
      invalidReasons: {},
      method: 'Exact model with bounded deterministic search.',
      notes: ['The search is incomplete. No proposals are available in this returned result.'],
      partialResultsUnavailable: !!progress?.evaluations,
      lastProgress: copy(progress),
      evaluatorStats: copy(progress?.evaluatorStats || null),
      analysisSnapshot: snapshotFor(request),
      requestSnapshot: copy(request),
    };
  }
  async function execute(request, onProgress, isCancelled) {
    if (!global.StabilityOptimizer || !global.OptimizerEvaluator)
      throw new Error('OptimizerJob needs the exact evaluator and search core.');
    if (!request || typeof request !== 'object' || !request.baseline || !Array.isArray(request.variables))
      throw new Error('An optimizer job needs a baseline and an explicit list of unlocked dimensions.');
    const captured = copy(request),
      variables = global.StabilityOptimizer.normalizeVariables(captured.baseline, captured.variables);
    const goal = captured.goal ?? 'target',
      targetForceN = captured.targetForceN ?? 2,
      budget = captured.budget ?? 80;
    if (!['target', 'maximize'].includes(goal)) throw new Error('Choose the target or maximize search goal.');
    if (!Number.isFinite(targetForceN) || targetForceN <= 0)
      throw new Error('The target force must be positive and finite.');
    if (!Number.isFinite(budget) || budget < 1) throw new Error('The evaluation budget must be a positive number.');
    const cancelled = () => typeof isCancelled === 'function' && isCancelled();
    const analysis = copy(captured.analysis || {});
    if (analysis.pushPercent === undefined) analysis.pushPercent = 100;
    captured.variables = variables;
    captured.goal = goal;
    captured.targetForceN = targetForceN;
    captured.budget = budget;
    captured.analysis = analysis;
    captured.preserveTilt = captured.preserveTilt !== false;
    const emit = (value) => {
      if (typeof onProgress === 'function') onProgress(copy(value));
    };
    if (cancelled()) return cancelledResult(captured);
    emit({
      phase: 'preparing',
      ...zeroStats(),
      budget,
      bestObjectiveN: null,
      bestForceN: null,
      targetReached: false,
      leastChangeToTargetScore: null,
      frontierSize: 0,
      cancelled: false,
      evaluatorStats: null,
    });
    // Let pending input/cancel messages run before the first exact geometry build.
    await yieldControl();
    if (cancelled()) return cancelledResult(captured);
    const evaluator = global.OptimizerEvaluator.create({
      baseline: captured.baseline,
      variableKeys: variables.map((v) => v.key),
      analysis,
      engraving: captured.engraving || null,
      preserveTilt: captured.preserveTilt,
    });
    const result = await global.StabilityOptimizer.search({
      baseline: captured.baseline,
      variables,
      evaluate: (state) => evaluator.evaluate(state),
      goal,
      targetForceN,
      budget,
      isCancelled: cancelled,
      yieldControl,
      onProgress: (progress) => emit({ ...progress, evaluatorStats: copy(evaluator.stats) }),
    });
    result.evaluatorStats = copy(evaluator.stats);
    result.analysisSnapshot = snapshotFor(captured);
    result.requestSnapshot = copy(captured);
    return result;
  }
  global.OptimizerJob = { execute, cancelledResult, snapshotFor, version: '1.0.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.OptimizerJob;
})(typeof window === 'undefined' ? globalThis : window);
