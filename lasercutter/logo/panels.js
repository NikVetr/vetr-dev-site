import { byId as $ } from './controls.js';
/* Specific, reviewable remedies for geometric warnings. No state is changed. */
(function (global) {
  'use strict';
  const EPS = 1e-6,
    copy = (v) =>
      Array.isArray(v)
        ? v.map(copy)
        : v && typeof v === 'object'
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]))
          : v;
  const ordered = (v) =>
    Array.isArray(v)
      ? v.map(ordered)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, ordered(v[k])]),
          )
        : v;
  const stable = (v) => JSON.stringify(ordered(v));
  const displayKeys = new Set([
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
  const fingerprint = (s) => stable(Object.fromEntries(Object.entries(s).filter(([k]) => !displayKeys.has(k))));
  const equal = (a, b) =>
    typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-8 : stable(a) === stable(b);
  const labels = {
    screwLength: 'Screw length',
    insertLength: 'Insert length',
    upperWood: 'Upper base thickness',
    baseWood: 'Lower base thickness',
    wood: 'Front wood thickness',
    backWood: 'Back wood thickness',
    hardwareEndInset: 'End inset',
    hardwareSideInset: 'Side inset',
    screwPairs: 'Screw pairs',
    baseWidth: 'Base width',
    baseDepth: 'Base depth',
  };
  const roundUp = (x, step = 0.1) => Number((Math.ceil((x - 1e-9) / step) * step).toFixed(6));
  const roundDown = (x, step = 0.1) => Number((Math.floor((x + 1e-9) / step) * step).toFixed(6));
  const family = (code) => code.replace(/-(intersection|margin)$/, '');
  const metricFor = {
    outer: 'minimumOuterMargin',
    slot: 'minimumEntrySlotMargin',
    rail: 'minimumRailPocketMargin',
    neighbor: 'minimumFastenerGap',
    'insert-cover': 'insertCover',
    'screw-engagement': 'screwEngagement',
    'screw-end-clearance': 'screwEndClearance',
    'countersink-fit': 'countersinkCover',
  };
  const targetFor = (s, kind) =>
    kind === 'insert-cover'
      ? 1.5
      : kind === 'screw-engagement'
        ? Math.min(3, s.insertLength / 2)
        : kind === 'screw-end-clearance'
          ? 0.3
          : kind === 'countersink-fit'
            ? 0.6
            : 2;
  const infoMetrics = (s, h) => ({
    ...h,
    countersinkCover: s.baseWood - h.countersinkDepth,
    faceCover: Math.min(s.wood, s.matchFaces ? s.wood : s.backWood) - (s.metal + s.depthAllowance) / 2,
    baseCover: Math.min(s.baseWood, s.matchBase ? s.baseWood : s.upperWood) - (s.railHeight + s.depthAllowance) / 2,
  });
  function linkedPatch(s, raw) {
    const patch = { ...raw };
    if (s.matchBase) {
      if (Object.hasOwn(patch, 'baseWood')) patch.upperWood = patch.baseWood;
      else if (Object.hasOwn(patch, 'upperWood')) patch.baseWood = patch.upperWood;
    }
    if (s.matchFaces) {
      if (Object.hasOwn(patch, 'wood')) patch.backWood = patch.wood;
      else if (Object.hasOwn(patch, 'backWood')) patch.wood = patch.backWood;
    }
    if (s.matchHardwareInsets) {
      if (Object.hasOwn(patch, 'hardwareEndInset')) patch.hardwareSideInset = patch.hardwareEndInset;
      else if (Object.hasOwn(patch, 'hardwareSideInset')) patch.hardwareEndInset = patch.hardwareSideInset;
    }
    for (const key of Object.keys(patch)) if (equal(patch[key], s[key])) delete patch[key];
    return patch;
  }
  function repairScrewFor(s, raw, { preserveEngagement = false } = {}) {
    const patch = linkedPatch(s, raw),
      next = { ...s, ...patch };
    const min = next.baseWood + Math.min(3, next.insertLength / 2) + 0.025,
      max = next.baseWood + next.insertLength - 0.325;
    let value = preserveEngagement ? s.screwLength + (next.baseWood - s.baseWood) : next.screwLength;
    if (value < min) value = roundUp(min);
    if (value > max) value = roundDown(max);
    if (!equal(value, s.screwLength)) patch.screwLength = value;
    return patch;
  }
  function shapeLimits(s) {
    const limits = { ...global.LogoModel.controlLimits(s) };
    if (s.baseScrews !== false && s.logo !== 'motrpac')
      for (const [key, v] of Object.entries(global.BaseHardware.controlLimits(s))) {
        const p = limits[key];
        limits[key] = p ? { min: Math.max(p.min, v.min), max: Math.min(p.max, v.max) } : v;
      }
    return limits;
  }
  function withinLimits(s) {
    const ignored = new Set(['explode', 'grain', 'keyWidth']);
    if (s.matchFaces) ignored.add('backWood');
    if (s.matchBase) ignored.add('upperWood');
    if (s.matchPost) ignored.add('postWidth');
    if (s.matchHardwareInsets) ignored.add('hardwareSideInset');
    if (s.wordmark === false) {
      ignored.add('textHeight');
      ignored.add('textInset');
    }
    try {
      for (const [key, v] of Object.entries(shapeLimits(s))) {
        if (ignored.has(key) || s[key] === undefined) continue;
        if (typeof s[key] !== 'number' || !Number.isFinite(s[key]) || s[key] < v.min - EPS || s[key] > v.max + EPS)
          return false;
      }
      return true;
    } catch (error) {
      return false;
    }
  }
  let lastCache = null;
  function propose(input, scene, options = {}) {
    const s = copy(input),
      messages = [...new Set(options.warnings || scene?.warnings || [])],
      h = scene?.info?.baseHardware;
    const cacheKey = fingerprint(s) + '|' + stable(messages) + '|' + stable(h?.warningRecords || []);
    if (lastCache?.key === cacheKey && lastCache.sanitize === options.sanitize) return copy(lastCache.records);
    const structured = new Map((h?.warningRecords || []).map((r) => [r.message, r]));
    const records = messages.map((message, i) => ({
      code:
        structured.get(message)?.code ||
        (message === 'Less than 2 mm of wood remains above the upright pockets.' ? 'upright-cover' : 'notice-' + i),
      message,
      fixes: [],
    }));
    const hardwareEnabled =
      s.logo === 'rp' &&
      s.baseScrews !== false &&
      h &&
      global.BaseHardware?.inspect &&
      global.LogoModel?.baseHardwareContext;
    const before = hardwareEnabled ? infoMetrics(s, h) : null,
      cache = new Map();
    function evaluate(raw) {
      const patch = linkedPatch(s, raw),
        key = stable(patch);
      if (cache.has(key)) return cache.get(key);
      if (!Object.keys(patch).length || Object.values(patch).some((v) => typeof v !== 'number' || !Number.isFinite(v)))
        return null;
      const next = { ...s, ...patch };
      let after = null;
      try {
        if (hardwareEnabled) {
          const found = global.BaseHardware.inspect(next, global.LogoModel.baseHardwareContext(next));
          after = infoMetrics(next, found.info);
        }
      } catch (error) {
        cache.set(key, null);
        return null;
      }
      const candidate = {
        patch,
        next,
        after,
        score: Object.entries(patch).reduce((n, [k, v]) => n + ((v - s[k]) / Math.max(Math.abs(s[k]), 10)) ** 2, 0),
      };
      cache.set(key, candidate);
      return candidate;
    }
    function isSafe(c, code) {
      if (!c) return false;
      const kind = family(code),
        m = metricFor[kind],
        after = c.after;
      if (hardwareEnabled) {
        if (m && (!Number.isFinite(after[m]) || after[m] < targetFor(c.next, kind) - EPS)) return false;
        if (before.massGeometryValid && !after.massGeometryValid) return false;
        for (const [other, key] of Object.entries(metricFor)) {
          if (other === kind || !Number.isFinite(before[key]) || !Number.isFinite(after[key])) continue;
          const floor = Math.min(before[key], targetFor(c.next, other));
          if (after[key] < floor - EPS) return false;
        }
        for (const key of ['faceCover', 'baseCover'])
          if (Number.isFinite(before[key]) && after[key] < Math.min(before[key], 2) - EPS) return false;
      }
      if (
        kind === 'upright-cover' &&
        Math.min(c.next.wood, c.next.matchFaces ? c.next.wood : c.next.backWood) -
          (c.next.metal + c.next.depthAllowance) / 2 <
          2 - EPS
      )
        return false;
      return true;
    }
    function sanitizeSafe(c) {
      if (!withinLimits(c.next)) return false;
      if (typeof options.sanitize === 'function') {
        let clean;
        try {
          clean = options.sanitize(copy(c.next));
        } catch (error) {
          return false;
        }
        for (const k of new Set([...Object.keys(clean || {}), ...Object.keys(c.next)]))
          if (!equal(clean?.[k], c.next[k])) return false;
      }
      return true;
    }
    function makeFix(record, c) {
      const keys = Object.keys(c.patch),
        changes = keys.map((key) => ({
          key,
          label: labels[key] || key,
          from: s[key],
          to: c.patch[key],
          unit: key === 'screwPairs' ? 'pairs' : 'mm',
        }));
      const primary = keys.find((k) => !['backWood', 'upperWood', 'hardwareSideInset'].includes(k)) || keys[0];
      return {
        id:
          record.code +
          ':' +
          keys
            .sort()
            .map((k) => k + '=' + c.patch[k])
            .join(';'),
        label:
          'Change ' +
          (changes.length === 1
            ? changes[0].label.toLowerCase()
            : changes.map((v) => v.label.toLowerCase()).join(' + ')),
        key: primary,
        from: s[primary],
        to: c.patch[primary],
        patch: copy(c.patch),
        changes,
        verified: true,
        method: hardwareEnabled ? 'exact-hardware-inspection' : 'pocket-depth-check',
        note: keys.some((k) => k === 'screwLength' || k === 'insertLength')
          ? 'Match the model to the hardware you actually install.'
          : '',
      };
    }
    function assign(record, patches, max = 2) {
      const good = patches
          .map(evaluate)
          .filter((c) => isSafe(c, record.code))
          .sort((a, b) => a.score - b.score),
        seen = new Set(),
        fixes = [];
      for (const c of good) {
        const key = stable(c.patch);
        if (seen.has(key) || !sanitizeSafe(c)) continue;
        seen.add(key);
        fixes.push(makeFix(record, c));
        if (fixes.length >= max) break;
      }
      record.fixes = fixes;
    }
    function samples(min, max, start, n = 24) {
      if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return [];
      const values = [
        min,
        max,
        ...[-8, -4, -2, -1, -0.5, -0.2, 0.2, 0.5, 1, 2, 4, 8].map((v) => start + v),
        ...Array.from({ length: n + 1 }, (_, i) => min + ((max - min) * i) / n),
      ];
      return [
        ...new Set(
          values
            .filter((v) => v >= min - EPS && v <= max + EPS)
            .map((v) => Number((Math.round(v * 10) / 10).toFixed(6))),
        ),
      ].filter((v) => v >= min - EPS && v <= max + EPS && !equal(v, start));
    }
    const layoutPool = [];
    if (hardwareEnabled && records.some((r) => ['outer', 'slot', 'rail', 'neighbor'].includes(family(r.code)))) {
      const bounds = global.BaseHardware.controlLimits(s);
      for (const key of s.matchHardwareInsets ? ['hardwareEndInset'] : ['hardwareEndInset', 'hardwareSideInset'])
        for (const to of samples(bounds[key].min, bounds[key].max, s[key])) layoutPool.push({ [key]: to });
      for (let pairs = s.screwPairs - 1; pairs >= 1; pairs--) layoutPool.push({ screwPairs: pairs });
      // Larger base dimensions are evaluated with newly computed outlines, rail
      // pockets and entry slots, not the geometry of the current base.
      for (const key of ['baseWidth', 'baseDepth'])
        for (const to of samples(s[key] + 0.1, s[key] + Math.max(24, s[key] * 0.45), s[key], 24))
          layoutPool.push({ [key]: to });
      if (!s.matchHardwareInsets) {
        const a = samples(bounds.hardwareEndInset.min, bounds.hardwareEndInset.max, s.hardwareEndInset, 7),
          b = samples(bounds.hardwareSideInset.min, bounds.hardwareSideInset.max, s.hardwareSideInset, 7);
        for (const x of a.filter((_, i) => i % 3 === 0))
          for (const y of b.filter((_, i) => i % 3 === 0))
            layoutPool.push({ hardwareEndInset: x, hardwareSideInset: y });
      }
    }
    for (const record of records) {
      const kind = family(record.code),
        patches = [];
      if (hardwareEnabled) {
        if (kind === 'screw-engagement')
          patches.push({ screwLength: roundUp(s.baseWood + Math.min(3, s.insertLength / 2) + 0.025) });
        if (kind === 'screw-end-clearance')
          patches.push({ screwLength: roundDown(s.baseWood + s.insertLength - 0.325) });
        if (kind === 'insert-cover') {
          const upper = s.matchBase ? s.baseWood : s.upperWood,
            short = roundDown(upper - 1.55);
          if (short >= 2) patches.push(repairScrewFor(s, { insertLength: short }));
          patches.push(repairScrewFor(s, { upperWood: roundUp(s.insertLength + 1.55) }, { preserveEngagement: true }));
        }
        if (kind === 'countersink-fit' && h.countersinkDepth >= 0)
          patches.push(
            repairScrewFor(s, { baseWood: roundUp(h.countersinkDepth + 0.65) }, { preserveEngagement: true }),
          );
        if (['outer', 'slot', 'rail', 'neighbor'].includes(kind)) {
          const feasible = layoutPool
            .map(evaluate)
            .filter((c) => isSafe(c, record.code))
            .sort(
              (a, b) =>
                Number(Object.hasOwn(a.patch, 'screwPairs')) - Number(Object.hasOwn(b.patch, 'screwPairs')) ||
                a.score - b.score,
            );
          // Keep useful alternatives involving a different primary dimension/count,
          // rather than several almost-identical values of one offset.
          const seen = new Set();
          for (const c of feasible) {
            const group = Object.keys(c.patch).sort().join('|');
            if (seen.has(group)) continue;
            if (!sanitizeSafe(c)) continue;
            seen.add(group);
            record.fixes.push(makeFix(record, c));
            if (record.fixes.length === 2) break;
          }
          continue;
        }
      }
      if (kind === 'upright-cover') {
        const target = roundUp((s.metal + s.depthAllowance) / 2 + 2.025),
          patch = {};
        if (s.wood < target) patch.wood = target;
        if ((s.matchFaces ? s.wood : s.backWood) < target) patch.backWood = target;
        if (Object.keys(patch).length) patches.push(patch);
      }
      if (patches.length) assign(record, patches);
    }
    lastCache = { key: cacheKey, sanitize: options.sanitize, records: copy(records) };
    return records;
  }
  global.WarningFixes = { propose, fingerprint, labels, version: '1.0.0' };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.WarningFixes;
})(typeof window === 'undefined' ? globalThis : window);

/* Project comparison guidance. The thresholds below are not a product standard. */
(function (global) {
  'use strict';
  const EPS = 1e-9;
  const bands = Object.freeze([
    Object.freeze({
      min: 0,
      max: 1,
      status: 'below-reference',
      label: 'Below chosen push',
      tone: 'danger',
      meaning: 'The calculated tipping threshold is below the reference push.',
    }),
    Object.freeze({
      min: 1,
      max: 1.5,
      status: 'low-reserve',
      label: 'Low reserve',
      tone: 'warning',
      meaning: 'The tipping threshold is above the reference push, with less than 50% extra reserve.',
    }),
    Object.freeze({
      min: 1.5,
      max: 2,
      status: 'moderate-reserve',
      label: 'Moderate reserve',
      tone: 'neutral',
      meaning: 'The tipping threshold is 1.5 to less than 2 times the reference push.',
    }),
    Object.freeze({
      min: 2,
      max: 3,
      status: 'good-reserve',
      label: 'Good reserve',
      tone: 'good',
      meaning: 'The tipping threshold is 2 to less than 3 times the reference push.',
    }),
    Object.freeze({
      min: 3,
      max: null,
      status: 'high-reserve',
      label: 'High reserve',
      tone: 'good',
      meaning: 'The tipping threshold is at least 3 times the reference push.',
    }),
  ]);
  const basis =
    'These are custom workshop comparison bands for resistance to a specified horizontal push. They are not universal stability classes or a certification standard.';
  const targetNote =
    'The default reserve target of 2× the chosen push is a project starting point, not a mandated sculpture criterion.';
  const sources = Object.freeze({
    momentRatio: 'https://help.risa.com/risahelp/risafoot/Content/Stabilty%20and%20Overturning.htm',
    lampScope: 'https://webstore.iec.ch/en/publication/32500',
    lampClause: 'https://preview.sist.si/sist-preview/22010/5df45c62db6e441bb2afe939a597d258/IEC-60598-2-4-2017.pdf',
  });
  const tiltReferences = Object.freeze([
    Object.freeze({
      angleDeg: 6,
      label: 'Indoor portable-lamp reference',
      scope:
        'IEC 60598-2-4:2017 §4.7.3; lamp-specific incline test with sliding prevented. Comparison only; this sculpture is not certified by that test.',
    }),
    Object.freeze({
      angleDeg: 15,
      label: 'Outdoor portable-lamp reference',
      scope:
        'IEC 60598-2-4:2017 §4.7.3; lamp-specific incline test with sliding prevented. Comparison only; this sculpture is not certified by that test.',
    }),
  ]);
  function evaluate(balance, stability, options = {}) {
    const referenceForceN = options.referenceForceN ?? 1,
      reserveTarget = options.reserveTarget ?? 2,
      scope = options.scope ?? 'weakest';
    const r = {
      applicable: true,
      valid: false,
      status: 'unavailable',
      label: 'Estimate unavailable',
      tone: 'muted',
      referenceForceN: Number.isFinite(referenceForceN) ? referenceForceN : null,
      reserveTarget: Number.isFinite(reserveTarget) ? reserveTarget : null,
      scope,
      tipForceN: null,
      ratio: null,
      meetsTarget: null,
      targetTipForceN: null,
      atReferenceThreshold: false,
      restStatus: 'unknown',
      slideRatio: null,
      slidingForceN: null,
      firstMotionForceN: null,
      firstMotionRatio: null,
      firstMotion: 'unknown',
      meetsMotionTarget: null,
      idealTiltDeg: Number.isFinite(stability?.idealTiltDeg) ? stability.idealTiltDeg : null,
      angleDeg: null,
      pushHeightMm: Number.isFinite(stability?.pushHeightMm) ? stability.pushHeightMm : null,
      basis,
      targetNote,
      notes: [basis, targetNote],
    };
    if (balance?.analysisMode === 'mass-only' || ['flat', 'wall'].includes(balance?.displayMode)) {
      r.applicable = false;
      r.status = 'not-applicable';
      r.label = 'No freestanding tipping test';
      r.notes.push(
        'Flat and wall-mounted displays are not assessed as upright freestanding objects. Mounting strength is outside this analysis.',
      );
      return r;
    }
    if (!(Number.isFinite(referenceForceN) && referenceForceN > 0))
      r.notes.push('Choose a positive finite reference push.');
    if (!(Number.isFinite(reserveTarget) && reserveTarget >= 1))
      r.notes.push('Choose a finite reserve target of at least 1.');
    if (!['weakest', 'selected'].includes(scope))
      r.notes.push('Choose the weakest-direction or selected-direction scope.');
    const optionsValid =
      Number.isFinite(referenceForceN) &&
      referenceForceN > 0 &&
      Number.isFinite(reserveTarget) &&
      reserveTarget >= 1 &&
      ['weakest', 'selected'].includes(scope);
    const margin = balance?.minEdgeMm;
    if (balance?.valid === true && balance.supportAvailable !== false && Number.isFinite(margin))
      r.restStatus = margin > EPS ? 'inside' : margin < -EPS ? 'outside' : 'boundary';
    if (
      balance?.valid !== true ||
      balance.supportAvailable === false ||
      stability?.valid !== true ||
      !Number.isFinite(margin)
    ) {
      r.notes.push('Resolve missing or invalid geometry and support data before using a tipping rating.');
      return r;
    }
    if (!optionsValid) return r;
    const selected = scope === 'weakest' ? stability.weakest : stability;
    const tip = selected?.tipForceN,
      ratio = tip / referenceForceN,
      target = referenceForceN * reserveTarget;
    if (!(Number.isFinite(tip) && tip >= 0 && Number.isFinite(ratio) && Number.isFinite(target))) {
      r.notes.push('The tipping force or comparison ratio is unavailable or outside the finite numeric range.');
      return r;
    }
    Object.assign(r, {
      valid: true,
      tipForceN: tip,
      ratio,
      targetTipForceN: target,
      angleDeg: Number.isFinite(selected.angleDeg) ? selected.angleDeg : null,
      meetsTarget: ratio >= reserveTarget,
    });
    if (r.restStatus === 'outside' || r.restStatus === 'boundary') {
      Object.assign(r, {
        status: r.restStatus === 'outside' ? 'unstable-at-rest' : 'zero-rest-margin',
        label: r.restStatus === 'outside' ? 'Unstable at rest' : 'At support boundary',
        tone: 'danger',
        tipForceN: 0,
        ratio: 0,
        meetsTarget: false,
        firstMotionForceN: 0,
        firstMotionRatio: 0,
        firstMotion: 'unstable',
        meetsMotionTarget: false,
      });
      r.notes.push(
        r.restStatus === 'outside'
          ? 'The projected center of mass is outside the support boundary.'
          : 'The projected center of mass is on the support boundary; there is no positive tipping margin.',
      );
      return r;
    }
    const band = bands.find((b) => ratio >= b.min && (b.max === null || ratio < b.max));
    if (band) Object.assign(r, { status: band.status, label: band.label, tone: band.tone });
    // R=1 is impending tipping, not a positive reserve. Keep it explicit even
    // though it is the lower bound of the table's first above-reference band.
    if (Math.abs(ratio - 1) <= EPS) {
      r.atReferenceThreshold = true;
      r.status = 'at-reference-threshold';
      r.label = 'At tipping threshold';
      r.tone = 'warning';
      r.notes.push(
        'At a ratio of 1 the reference push reaches the calculated onset of tipping; there is no extra reserve.',
      );
    }
    r.notes.push(
      scope === 'weakest'
        ? 'The rating uses the weakest direction at the current push height.'
        : 'The rating applies only to the selected direction and push height; another direction can be weaker.',
    );
    const friction = stability.frictionCoefficient,
      sliding = stability.slidingForceN;
    if (
      Number.isFinite(friction) &&
      friction >= 0 &&
      Number.isFinite(sliding) &&
      sliding >= 0 &&
      Number.isFinite(sliding / referenceForceN)
    ) {
      const first = Math.min(tip, sliding),
        difference = sliding - tip,
        tolerance = EPS * Math.max(1, tip, sliding);
      Object.assign(r, {
        slidingForceN: sliding,
        slideRatio: sliding / referenceForceN,
        firstMotionForceN: first,
        firstMotionRatio: first / referenceForceN,
        firstMotion: Math.abs(difference) <= tolerance ? 'simultaneous' : difference < 0 ? 'slide' : 'tip',
        meetsMotionTarget: first / referenceForceN >= reserveTarget,
      });
      if (r.firstMotion === 'slide')
        r.notes.push(
          'Sliding is predicted before tipping in this direction. The tipping band does not rate resistance to all movement.',
        );
      else if (r.firstMotion === 'simultaneous')
        r.notes.push('Sliding and tipping have the same modeled onset within numerical precision.');
    } else
      r.notes.push(
        'Surface friction is unknown or unavailable. This is a tipping-only rating; the first-motion threshold cannot be established.',
      );
    r.notes.push(
      'Static rigid-body estimate only; impact, joint looseness, bending, mounting strength and material failure are not rated.',
    );
    return r;
  }
  global.StabilityGuidance = { evaluate, bands, basis, targetNote, sources, tiltReferences };
})(typeof window === 'undefined' ? globalThis : window);

/* Assembly balance controls; dimensions remain in the sculpture model. */
(function (global) {
  'use strict';
  const SIG = (n) => (Number.isFinite(n) ? Number(n.toPrecision(3)).toString() : 'unavailable');
  function create(options) {
    const {
      viewer,
      canvas,
      overlay,
      getState,
      getScene,
      getSettings,
      onSettings,
      onAssemble,
      formatDimension,
      onReport,
    } = options;
    const view = viewer
      ? global.BalanceView.create({ viewer, canvas, overlay })
      : {
          setData() {},
          getPrimitives() {
            return { active: false, items: [], width: canvas.clientWidth || 800, height: canvas.clientHeight || 600 };
          },
          drawToCanvas() {
            return 0;
          },
          destroy() {},
        };
    let balance = null,
      stability = null,
      guidance = null,
      densityRows = [],
      densitySignature = '';
    const settings = () => getSettings(),
      densityDefaults = global.MaterialDensities.defaults;
    const force = (n) => {
      if (!Number.isFinite(n)) return '—';
      const nn = Number(n.toPrecision(3)) + ' N',
        lb = Number((n / 4.4482216152605).toPrecision(3)) + ' lbf';
      return settings().units === 'in' ? lb + ' / ' + nn : settings().units === 'both' ? nn + ' / ' + lb : nn;
    };
    const signed = (n) => (n > 1e-7 ? '+' : '') + formatDimension(Math.abs(n) < 1e-7 ? 0 : n, 2);
    const setText = (id, text) => {
      if ($(id)) $(id).textContent = text;
    };
    const hide = (id, hidden) => {
      if ($(id)) $(id).hidden = hidden;
    };
    const referenceScale = () => (settings().units === 'in' ? 4.4482216152605 : 1);
    function numeric(el) {
      const raw = String(el.value).trim();
      if (!raw) return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    }
    function updateDensities() {
      const box = $('density-rows');
      if (!box) return;
      const keys = [...new Set((balance?.parts || []).map((p) => p.materialKey))].filter((k) => densityDefaults[k]);
      const signature = keys.join('|');
      if (signature !== densitySignature) {
        box.replaceChildren();
        densityRows = [];
        densitySignature = signature;
        for (const key of keys) {
          const row = document.createElement('div'),
            label = document.createElement('label'),
            input = document.createElement('input'),
            unit = document.createElement('span'),
            source = document.createElement('a');
          row.className = 'density-row';
          const id = 'density-' + key;
          label.setAttribute('for', id);
          label.textContent = densityDefaults[key].label;
          input.setAttribute('id', id);
          input.type = 'number';
          input.min = '1';
          input.max = '30000';
          input.step = 'any';
          input.setAttribute('aria-label', densityDefaults[key].label + ' density, kilograms per cubic metre');
          input.title = densityDefaults[key].note;
          unit.textContent = 'kg/m³';
          unit.className = 'density-unit';
          source.href = densityDefaults[key].source;
          source.target = '_blank';
          source.rel = 'noopener';
          source.textContent = 'ref';
          source.title = densityDefaults[key].note;
          input.addEventListener('change', () => {
            const n = numeric(input);
            if (n === null || n < 1 || n > 30000) {
              refresh();
              return;
            }
            const values = { ...settings().densityOverrides, [key]: n };
            onSettings({ densityOverrides: values });
          });
          row.append(label, input, unit, source);
          box.appendChild(row);
          densityRows.push({ key, input });
        }
      }
      for (const { key, input } of densityRows)
        input.value = settings().densityOverrides?.[key] ?? densityDefaults[key].densityKgM3;
    }
    function updateParts() {
      const body = $('mass-parts');
      if (!body) return;
      body.replaceChildren();
      const groups = new Map(),
        woodParts = new Map(global.LogoModel.woodParts(getState().logo).map((p) => [p.key, p]));
      for (const p of balance?.parts || []) {
        const wood = woodParts.get(p.id),
          hardware = p.id.startsWith('screw-') ? 'screws' : p.id.startsWith('insert-') ? 'inserts' : null;
        const key = hardware || (wood?.group === 'logo' ? wood.pairKey + '|' + p.materialKey : p.id);
        if (!groups.has(key))
          groups.set(key, {
            label:
              hardware === 'screws'
                ? 'Base screws'
                : hardware === 'inserts'
                  ? 'Threaded inserts'
                  : wood?.pairLabel || p.label || p.id,
            materialKey: p.materialKey,
            massG: 0,
            count: 0,
          });
        const g = groups.get(key);
        g.massG += p.massG;
        g.count++;
      }
      for (const g of groups.values()) {
        const tr = document.createElement('tr');
        for (const text of [
          g.label + (g.count > 1 ? ' × ' + g.count : ''),
          densityDefaults[g.materialKey]?.label || g.materialKey,
          SIG(g.massG) + ' g',
        ]) {
          const td = document.createElement('td');
          td.textContent = text;
          tr.appendChild(td);
        }
        body.appendChild(tr);
      }
    }
    function updateSection() {
      const svg = $('joint-section-svg');
      if (!svg) return;
      const frame = global.BalanceView.drawJointSection(svg, getState(), {
        showShims: settings().showShims !== false,
        shimPlan: global.BaseShims?.plan(getState(), settings()),
        formatLength: (n) => formatDimension(n, 5),
      });
      const d = frame.dimensions;
      if (d)
        setText(
          'joint-shim-readout',
          'Nominal side gap ' +
            formatDimension(d.sideShimNominalMm, 5) +
            ' each; nominal top/bottom gap ' +
            formatDimension(d.verticalShimEachNominalMm, 5) +
            ' each. The blue pads show the planned stock; see the cutting estimate for remaining clearance.',
        );
      if ($('show-shims')) $('show-shims').checked = settings().showShims !== false;
    }
    function updateGuidance() {
      const a = settings(),
        g = guidance,
        isM = getState().logo === 'motrpac',
        scale = referenceScale();
      hide('stability-guidance', isM);
      if ($('reference-force')) {
        $('reference-force').min = String(Math.min(0.01, a.referenceForceN ?? 1) / scale);
        $('reference-force').max = String(Math.max(5, (a.referenceForceN ?? 1) * 1.2) / scale);
        $('reference-force').step = 'any';
      }
      for (const id of ['reference-force', 'reference-force-value'])
        if ($(id)) $(id).value = String(Number(((a.referenceForceN ?? 1) / scale).toPrecision(9)));
      if ($('reference-force-value')) {
        $('reference-force-value').min = '0';
        $('reference-force-value').step = 'any';
      }
      setText('reference-force-unit', a.units === 'in' ? 'lbf' : 'N');
      if ($('reserve-target')) $('reserve-target').max = String(Math.max(5, (a.reserveTarget ?? 2) * 1.2));
      for (const id of ['reserve-target', 'reserve-target-value']) if ($(id)) $(id).value = a.reserveTarget ?? 2;
      for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-reserve-scope]')))
        b.setAttribute('aria-pressed', String(b.dataset.reserveScope === (a.reserveScope || 'weakest')));
      for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-reference-force]')))
        b.setAttribute(
          'aria-pressed',
          String(Math.abs(Number(b.dataset.referenceForce) - (a.referenceForceN ?? 1)) < 1e-9),
        );
      setText(
        'guidance-label',
        g?.applicable === false ? 'Not applicable' : g?.valid ? 'Tipping: ' + g.label : 'Estimate unavailable',
      );
      if ($('guidance-label')) $('guidance-label').setAttribute('data-tone', g?.tone || 'muted');
      if ($('guidance-card')) $('guidance-card').setAttribute('data-tone', g?.tone || 'muted');
      if ($('guidance-range')) {
        $('guidance-range').value = String(Math.max(0, Math.min(3, g?.ratio || 0)));
        $('guidance-range').setAttribute(
          'aria-label',
          'Tipping reserve ratio, displayed up to 3 times the reference push',
        );
      }
      setText('guidance-ratio', g?.valid && Number.isFinite(g.ratio) ? SIG(g.ratio) + '×' : '—');
      if (!g?.valid) {
        for (const id of [
          'guidance-detail',
          'guidance-target',
          'guidance-sliding',
          'guidance-at-rest',
          'guidance-benchmarks',
        ])
          setText(id, '');
        return;
      }
      setText(
        'guidance-detail',
        (g.scope === 'weakest' ? 'Weakest direction' : 'Selected direction') +
          ' at the current push height: ' +
          force(g.tipForceN) +
          ' tipping threshold ÷ ' +
          force(g.referenceForceN) +
          ' reference push.',
      );
      setText(
        'guidance-target',
        'Chosen target: ' +
          SIG(g.reserveTarget) +
          '× reference (' +
          force(g.targetTipForceN) +
          '). ' +
          (g.meetsTarget ? 'Target reached in this estimate.' : 'Target not yet reached.'),
      );
      setText(
        'guidance-at-rest',
        g.restStatus === 'inside'
          ? 'At rest: stable on a level surface in this rigid model.'
          : g.restStatus === 'boundary'
            ? 'At rest: on the support boundary, with no positive tipping margin.'
            : g.restStatus === 'outside'
              ? 'At rest: the projected center of mass lies outside the support footprint.'
              : 'At-rest support is unavailable.',
      );
      let sliding =
        'Overall movement reserve is unknown while surface friction is unknown. The band rates tipping only.';
      if (Number.isFinite(g.firstMotionForceN) && Number.isFinite(g.slideRatio))
        sliding =
          (g.firstMotion === 'slide'
            ? 'Sliding occurs first'
            : g.firstMotion === 'simultaneous'
              ? 'Sliding and tipping have the same modeled threshold'
              : 'Tipping occurs first') +
          ': ' +
          force(g.firstMotionForceN) +
          ' (' +
          SIG(g.firstMotionRatio) +
          '× reference). Sliding alone: ' +
          force(g.slidingForceN) +
          '.';
      if (g.firstMotion === 'unstable') sliding = 'No positive force reserve is available at this support position.';
      setText('guidance-sliding', sliding);
      $('guidance-sliding')?.classList.toggle('has-risk', g.firstMotion === 'slide' || g.firstMotion === 'unstable');
      const tilt = g.idealTiltDeg;
      setText(
        'guidance-benchmarks',
        Number.isFinite(tilt)
          ? 'Calculated tilt threshold: ' +
              Number(tilt.toFixed(1)) +
              '°. Relative to portable-lamp references: ' +
              [6, 15]
                .map((n) => (Math.abs(tilt - n) < 1e-8 ? 'at ' : tilt > n ? 'above ' : 'below ') + n + '°')
                .join('; ') +
              '. These are lamp-specific comparisons, not sculpture compliance.'
          : 'No calculated tilt threshold is available.',
      );
    }
    function updateReadouts() {
      const s = getState(),
        a = settings(),
        inAssembly = ['assembled', 'stability'].includes(s.view) && !(s.explode > 0),
        isM = s.logo === 'motrpac',
        wall = isM && a.motrpacDisplay === 'wall';
      hide('show-stability-row', isM);
      hide('balance-margin-row', isM);
      hide('balance-height-row', wall);
      hide('horizontal-push', isM);
      setText('balance-height-label', isM ? 'CoM above surface' : 'CoM height');
      setText(
        'm-display-note',
        wall
          ? 'Wall-mounted display. The center of mass is shown; hangers, anchors and attachment strength are not modeled.'
          : 'Flat display, with the back wooden faces resting on the surface. This is not an upright freestanding design.',
      );
      if ($('show-balance')) $('show-balance').checked = a.showBalance !== false;
      if ($('show-stability')) {
        $('show-stability').checked = s.view === 'stability' || !!a.showStability;
        $('show-stability').disabled = s.view === 'stability';
      }
      if ($('show-balance')) {
        $('show-balance').checked = s.view === 'stability' || a.showBalance !== false;
        $('show-balance').disabled = s.view === 'stability';
      }
      setText(
        'balance-mode-note',
        inAssembly
          ? 'Overlay markers show through the wood; they are not physical parts.' +
              (!isM
                ? ' The projection outline is displayed ' +
                  formatDimension(global.BalanceView.projectionOffsetMm ?? 6, 2) +
                  ' below the base for visibility; calculations use the actual contact plane.'
                : '')
          : 'Readouts always describe the complete assembly. Show the assembled model to see the overlays.',
      );
      if (!balance) {
        for (const id of [
          'balance-mass',
          'balance-height',
          'balance-margin',
          'tip-force',
          'push-force-0',
          'push-force-90',
          'push-force-180',
          'push-force-270',
        ])
          setText(id, '—');
        for (const id of [
          'balance-offset',
          'balance-support',
          'push-height-readout',
          'weakest-tip-force',
          'tilt-angle',
          'sliding-readout',
          'balance-notes',
        ])
          setText(id, '');
        setText(
          'balance-status',
          'No current assembly estimate is available. Resolve any model error shown in the viewer.',
        );
        updateGuidance();
        updateParts();
        updateSection();
        return;
      }
      setText('balance-mass', Number.isFinite(balance.massG) ? '≈ ' + SIG(balance.massG) + ' g' : '—');
      setText('balance-height', Number.isFinite(balance.heightMm) ? formatDimension(balance.heightMm, 2) : '—');
      setText('balance-margin', Number.isFinite(balance.minEdgeMm) ? formatDimension(balance.minEdgeMm, 2) : '—');
      setText(
        'balance-offset',
        !isM && balance.offset
          ? 'Offset from footprint center: left/right ' +
              signed(balance.offset[0]) +
              '; front/back ' +
              signed(balance.offset[1]) +
              '.'
          : '',
      );
      setText(
        'balance-support',
        isM
          ? 'Mass and center of mass are reported for the chosen display orientation. No freestanding tipping rating is applied.'
          : balance.support?.assumption || '',
      );
      const issue = !balance.valid || (!isM && (!balance.supportAvailable || !(balance.minEdgeMm > 0)));
      setText(
        'balance-status',
        !balance.valid
          ? 'Check the geometry before relying on this estimate.'
          : isM
            ? wall
              ? 'Wall-mounted: mass and center of mass only.'
              : 'Lying flat: mass and center of mass only.'
            : !balance.supportAvailable
              ? 'No supporting footprint is available.'
              : balance.minEdgeMm > 0
                ? 'The ground projection lies inside the assumed support footprint.'
                : balance.minEdgeMm < 0
                  ? 'The ground projection is outside the support boundary.'
                  : 'The ground projection is on the support boundary.',
      );
      $('balance-status')?.classList.toggle('has-risk', issue);
      for (const id of ['push-percent', 'push-percent-value']) if ($(id)) $(id).value = a.pushPercent ?? 100;
      for (const id of ['push-angle', 'push-angle-value']) if ($(id)) $(id).value = a.pushAngle ?? 0;
      setText(
        'push-height-readout',
        stability
          ? 'Horizontal push at ' + formatDimension(stability.pushHeightMm, 2) + ' above the support surface.'
          : '',
      );
      setText('tip-force', stability?.valid ? '≈ ' + force(stability.tipForceN) : '—');
      setText(
        'weakest-tip-force',
        stability?.valid ? 'Weakest direction: ≈ ' + force(stability.weakest?.tipForceN) + '.' : '',
      );
      setText(
        'tilt-angle',
        stability?.valid && Number.isFinite(stability.idealTiltDeg)
          ? 'Ideal fixed-contact tilt threshold: ≈ ' + Number(stability.idealTiltDeg.toFixed(1)) + '°.'
          : '',
      );
      const angle = (((a.pushAngle || 0) % 360) + 360) % 360;
      for (const button of /** @type {NodeListOf<HTMLElement>} */ (
        document.querySelectorAll('[data-push-direction]')
      )) {
        const dir = Number(button.dataset.pushDirection),
          item = stability?.cardinal?.find((p) => Math.abs(p.angleDeg - dir) < 1e-7);
        button.setAttribute('aria-pressed', String(Math.abs(angle - dir) < 1e-7));
        const value = $('push-force-' + dir);
        if (value) value.textContent = item ? '≈ ' + force(item.tipForceN) : '—';
      }
      if ($('friction-enabled')) $('friction-enabled').checked = !!a.frictionEnabled;
      for (const id of ['friction', 'friction-value'])
        if ($(id)) {
          $(id).value = a.frictionCoefficient ?? 0.4;
          $(id).disabled = !a.frictionEnabled;
        }
      if ($('friction')) $('friction').max = String(Math.max(1.5, (a.frictionCoefficient || 0) * 1.2));
      const motion = {
        slide: 'Sliding is predicted before tipping for this push.',
        tip: 'Tipping is predicted before sliding for this push.',
        simultaneous: 'Sliding and tipping have similar predicted thresholds.',
        unstable: 'The model has no positive tipping margin in this state.',
      };
      setText(
        'sliding-readout',
        a.frictionEnabled && stability?.valid
          ? 'Sliding threshold ≈ ' + force(stability.slidingForceN) + '. ' + (motion[stability.firstMotion] || '')
          : 'Surface friction is unknown; the tipping estimate assumes it does not slide first.',
      );
      setText('balance-notes', (balance.notes || []).join(' '));
      updateGuidance();
      updateDensities();
      updateParts();
      updateSection();
    }
    function refresh() {
      const scene = getScene(),
        s = getState(),
        a = settings();
      balance = scene?.massGeometry
        ? global.MassProperties.estimate(scene.massGeometry, a.densityOverrides || {})
        : null;
      const height = scene?.massGeometry?.assembledHeightMm ?? scene?.info?.assembledHeight;
      stability =
        s.logo === 'rp' && balance && balance.analysisMode !== 'mass-only' && Number.isFinite(height)
          ? global.MassProperties.stability(balance, {
              pushHeightMm: (height * (a.pushPercent ?? 100)) / 100,
              angleDeg: a.pushAngle ?? 0,
              friction: a.frictionEnabled ? a.frictionCoefficient : null,
            })
          : null;
      guidance = global.StabilityGuidance.evaluate(balance, stability, {
        referenceForceN: a.referenceForceN ?? 1,
        reserveTarget: a.reserveTarget ?? 2,
        scope: a.reserveScope || 'weakest',
      });
      if (scene) {
        scene.balance = balance;
        scene.stability = stability;
        scene.info.balance = balance
          ? {
              valid: balance.valid,
              analysisMode: balance.analysisMode,
              displayMode: balance.displayMode,
              notes: balance.notes,
              supportAssumption: balance.support?.assumption,
              estimatedMassG: balance.massG,
              center: balance.center,
              projection: balance.projection,
              heightMm: balance.heightMm,
              minEdgeMm: balance.minEdgeMm,
            }
          : null;
        scene.info.stabilityGuidance = guidance;
      }
      const analysisMode = s.logo === 'rp' && s.view === 'stability';
      const overlayStability =
        analysisMode && stability
          ? {
              ...stability,
              ...stability.weakest,
              firstMotion:
                Number.isFinite(stability.slidingForceN) && stability.slidingForceN < stability.weakest?.tipForceN
                  ? 'slide'
                  : stability.firstMotion === 'unstable'
                    ? 'unstable'
                    : 'unknown',
            }
          : stability;
      view.setData({
        balance,
        state: s,
        enabled: analysisMode || a.showBalance !== false,
        stability: overlayStability,
        showStability: s.logo === 'rp' && (analysisMode || !!a.showStability),
      });
      updateReadouts();
      return { balance, stability, guidance };
    }
    function reportText() {
      const length = (n) => (Number.isFinite(n) ? formatDimension(n, 3) : 'unavailable'),
        fixed = (n, d = 3) => (Number.isFinite(n) ? n.toFixed(d) : 'unavailable'),
        vector = (v) =>
          Array.isArray(v) && v.every(Number.isFinite) ? v.map((n) => n.toFixed(3)).join(', ') : 'unavailable';
      const s = getState(),
        a = settings(),
        isM = s.logo === 'motrpac',
        wall = isM && a.motrpacDisplay === 'wall',
        g = guidance;
      const lines = [
        isM ? 'Logo workshop — mass and center-of-mass estimate' : 'Logo workshop — static balance estimate',
        isM ? 'MoTrPAC' : 'Rethink Priorities',
        '',
        'Display arrangement: ' +
          (isM ? (wall ? 'wall-mounted' : 'lying flat, face up') : 'upright freestanding RP sculpture'),
        'Geometry / estimate status: ' +
          (balance?.valid
            ? 'valid under the stated modeling assumptions'
            : 'INVALID — resolve the geometry or input issues before using these results'),
        'Estimated total mass: ' + (Number.isFinite(balance?.massG) ? SIG(balance.massG) + ' g' : 'unavailable'),
        'Center of mass [x,y,z], mm: ' + vector(balance?.center),
      ];
      if (isM) {
        lines.push(
          '',
          'Freestanding tipping analysis: not applicable to this display arrangement.',
          'Mass and center of mass describe the complete assembly in the selected orientation.',
          wall
            ? 'Wall hangers, anchor locations, pull-out resistance and mounting strength are not modeled.'
            : 'The flat display is shown with its rear wooden faces against the surface. No upright tipping rating is assigned.',
          'Finish, adhesive and fitted shims are excluded from the mass estimate.',
        );
      } else {
        lines.push(
          'Ground projection [x,y,z], mm: ' + vector(balance?.projection),
          'CoM height: ' + length(balance?.heightMm),
          'Nearest support edge: ' + length(balance?.minEdgeMm),
          '',
          balance?.support?.assumption || '',
          '',
          'HORIZONTAL PUSH / STATIC TIPPING',
          'Push height above support: ' + length(stability?.pushHeightMm),
          'Selected push direction: ' + (a.pushAngle ?? 0) + ' deg (0=front, 90=right, 180=rear, 270=left)',
          'Selected direction tipping force: ' + force(stability?.tipForceN),
          'Weakest direction tipping force: ' + force(stability?.weakest?.tipForceN),
        );
        for (const p of stability?.cardinal || [])
          lines.push((p.label || p.angleDeg + ' deg') + ': ' + force(p.tipForceN));
        lines.push(
          'Ideal fixed-contact tilt threshold: ' +
            (Number.isFinite(stability?.idealTiltDeg) ? stability.idealTiltDeg.toFixed(2) + ' deg' : 'unavailable'),
          a.frictionEnabled
            ? 'Assumed static friction coefficient: ' +
                a.frictionCoefficient +
                '; sliding force: ' +
                force(stability?.slidingForceN)
            : 'Static friction unknown; sliding may occur before tipping.',
          '',
          'WORKSHOP COMPARISON GUIDANCE',
          global.StabilityGuidance.basis,
          'Reference push: ' +
            force(a.referenceForceN ?? 1) +
            ' (chosen comparison load; not a standardized bump force)',
          'Push height for comparison: ' + length(stability?.pushHeightMm),
          'Rated direction scope: ' +
            (g?.scope || a.reserveScope || 'weakest') +
            (Number.isFinite(g?.angleDeg) ? ' (' + fixed(g.angleDeg, 2) + ' deg)' : ''),
          'At-rest support status: ' + (g?.restStatus || 'unknown'),
          'Tipping reserve ratio: ' + (g?.valid ? SIG(g.ratio) + 'x' : 'unavailable'),
          'Custom band: ' + (g?.valid ? g.label : 'unavailable'),
          'Chosen reserve target: ' +
            SIG(a.reserveTarget ?? 2) +
            'x reference; ' +
            (g?.valid ? (g.meetsTarget ? 'reached' : 'not yet reached') : 'unavailable'),
          global.StabilityGuidance.targetNote,
          Number.isFinite(g?.firstMotionForceN)
            ? 'First modeled movement: ' +
                g.firstMotion +
                ' at ' +
                force(g.firstMotionForceN) +
                ' (' +
                SIG(g.firstMotionRatio) +
                'x reference).'
            : 'First-movement threshold: unknown while friction is unknown or unavailable.',
        );
        if (Number.isFinite(g?.slideRatio))
          lines.push(
            'Sliding reserve ratio: ' +
              SIG(g.slideRatio) +
              'x; overall movement target ' +
              (g.meetsMotionTarget ? 'reached in this estimate' : 'not reached'),
          );
        lines.push('', 'Custom tipping bands (lower bound included; upper bound excluded):');
        for (const b of global.StabilityGuidance.bands)
          lines.push(b.min + ' <= ratio' + (b.max === null ? '' : ' < ' + b.max) + ': ' + b.label + '. ' + b.meaning);
        lines.push(
          'Exactly 1: at the tipping threshold, with no extra reserve.',
          '',
          'LAMP-SPECIFIC TILT COMPARISONS — NOT SCULPTURE COMPLIANCE',
        );
        for (const ref of global.StabilityGuidance.tiltReferences)
          lines.push(ref.angleDeg + ' deg: ' + ref.label + '. ' + ref.scope);
        lines.push(
          'The lamp test uses its least favorable normal-use adjustment with the appropriate light source installed and sliding prevented. The app does not perform that physical test.',
          'Rigid-body static estimate on a level surface. Impact, flex, joint strength and material failure are not rated. Actual density, workmanship and surface friction affect the result.',
        );
      }
      lines.push('', 'PARTS: volume mm3; density kg/m3; mass g; centroid mm');
      for (const p of balance?.parts || [])
        lines.push(
          [p.label || p.id, fixed(p.volumeMM3, 2), p.densityKgM3, fixed(p.massG), vector(p.centroid)].join(' | '),
        );
      lines.push('', ...(balance?.notes || []), '', 'DENSITY REFERENCES');
      for (const key of [...new Set((balance?.parts || []).map((p) => p.materialKey))]) {
        const d = densityDefaults[key];
        if (d)
          lines.push(
            d.label +
              ': ' +
              (a.densityOverrides?.[key] ?? d.densityKgM3) +
              ' kg/m3' +
              (a.densityOverrides?.[key] ? ' (user override)' : ' (reference estimate)'),
            d.note,
            d.source,
          );
      }
      if (!isM)
        lines.push(
          '',
          'Statics reference: https://mechanicsmap.org/websites/7_friction/7-2_slipping_vs_tipping/slippingvstipping.html',
          'Moment-ratio reference (structural-footing numerical code criteria are not transferred): ' +
            global.StabilityGuidance.sources.momentRatio,
          'Portable-lamp standard scope: ' + global.StabilityGuidance.sources.lampScope,
          'Portable-lamp test clause: ' + global.StabilityGuidance.sources.lampClause,
        );
      return lines.join('\n');
    }
    function bindNumber(ids, key, transform = (n) => n) {
      for (const id of ids) {
        const el = $(id);
        if (!el) continue;
        el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
          const value = numeric(el);
          if (value === null) {
            refresh();
            return;
          }
          onSettings({ [key]: transform(value) });
        });
      }
    }
    for (const [id, key] of [
      ['show-balance', 'showBalance'],
      ['show-stability', 'showStability'],
      ['friction-enabled', 'frictionEnabled'],
      ['show-shims', 'showShims'],
    ])
      $(id)?.addEventListener('change', () => onSettings({ [key]: $(id).checked }));
    bindNumber(['push-percent', 'push-percent-value'], 'pushPercent', (n) => Math.max(1, Math.min(100, n)));
    bindNumber(['push-angle', 'push-angle-value'], 'pushAngle', (n) => Math.max(0, Math.min(360, n)));
    bindNumber(['friction', 'friction-value'], 'frictionCoefficient', (n) => Math.max(0, n));
    for (const id of ['reference-force', 'reference-force-value']) {
      const el = $(id);
      if (el)
        el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
          const n = numeric(el),
            value = n === null ? null : n * referenceScale();
          if (value === null || !Number.isFinite(value) || value <= 0) {
            refresh();
            return;
          }
          onSettings({ referenceForceN: value });
        });
    }
    for (const id of ['reserve-target', 'reserve-target-value']) {
      const el = $(id);
      if (el)
        el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
          const n = numeric(el);
          if (n === null || n < 1) {
            refresh();
            return;
          }
          onSettings({ reserveTarget: n });
        });
    }
    for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-reserve-scope]')))
      b.addEventListener('click', () => onSettings({ reserveScope: b.dataset.reserveScope }));
    for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-reference-force]')))
      b.addEventListener('click', () => onSettings({ referenceForceN: Number(b.dataset.referenceForce) }));
    for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-push-direction]')))
      b.addEventListener('click', () => onSettings({ pushAngle: Number(b.dataset.pushDirection) }));
    $('balance-assemble')?.addEventListener('click', () => onAssemble('perspective'));
    $('balance-top')?.addEventListener('click', () => onAssemble('top'));
    $('reset-densities')?.addEventListener('click', () => onSettings({ densityOverrides: {} }));
    $('save-balance-report')?.addEventListener('click', () => onReport(reportText()));
    refresh();
    return {
      refresh,
      getBalance: () => balance,
      getStability: () => stability,
      getGuidance: () => guidance,
      getPrimitives: () => view.getPrimitives(),
      reportText,
      drawToCanvas: (ctx, w, h) => view.drawToCanvas(ctx, w, h),
      destroy: () => view.destroy(),
    };
  }
  global.BalancePanel = { create };
})(typeof window === 'undefined' ? globalThis : window);

/* Familiar-object angle references and the true weakest-edge tilt section.
 * References are explicitly simplified rigid-body models, not product tests.
 * No reference force is inferred from an angle: mass and push height matter.
 */
(function (global) {
  'use strict';
  const DEG = 180 / Math.PI,
    EPS = 1e-8;
  const assumptions =
    'Reference models, not measured product tests. Both assume a centered, fixed center of mass halfway up the container. Actual contact feet, fill level, liquid movement and friction change real behavior.';
  const meaning =
    'A larger angle means more lean is needed to bring the center of mass over a supporting edge. It does not by itself mean a greater force is needed to knock the object over.';
  const rawReferences = [
    {
      id: 'water',
      label: 'Full 500 mL water bottle',
      shortLabel: 'Water bottle',
      heightMm: 210,
      bodyDiameterMm: 64,
      supportDiameterMm: 64,
      centerHeightMm: 105,
      source: 'https://ckpetpackaging.co.za/pet-bottles/',
      sourceLabel: 'CK-PET: 500 mL Waves bottle dimensions',
      assumptions:
        '210 mm overall height and 64 mm body diameter from the manufacturer. The 64 mm circular support and center of mass at 105 mm are simplifying assumptions, not measured contact geometry or mass properties.',
    },
    {
      id: 'can',
      label: 'Full soda can · Coke-size',
      shortLabel: 'Soda can',
      heightMm: 122.22,
      bodyDiameterMm: 66.1,
      supportDiameterMm: 47.24,
      centerHeightMm: 61.11,
      source: 'https://www.cnshining.com/product/355ml-standard-can',
      sourceLabel: 'Shining Packaging: standard 355 mL can dimensions',
      assumptions:
        '122.22 mm open-can height and 47.24 mm stand diameter from a standard 355 mL can specification. Center of mass at 61.11 mm is assumed. This is a Coke-sized reference, not a tested Coca-Cola product.',
    },
  ];
  const references = Object.freeze(
    rawReferences.map((r) =>
      Object.freeze({ ...r, angleDeg: Math.atan2(r.supportDiameterMm / 2, r.centerHeightMm) * DEG }),
    ),
  );
  const number = (n) => Number(n.toFixed(1)).toString();
  function compare(angleDeg) {
    if (!Number.isFinite(angleDeg) || angleDeg < 0 || angleDeg >= 90)
      return {
        valid: false,
        angleDeg: null,
        references: [],
        nearest: null,
        summary: 'No valid tilt estimate is available.',
      };
    const rows = references.map((r) => ({ ...r, differenceDeg: angleDeg - r.angleDeg }));
    const nearest = rows.reduce((a, b) => (Math.abs(a.differenceDeg) <= Math.abs(b.differenceDeg) ? a : b));
    let summary;
    if (angleDeg <= EPS) summary = 'There is no positive lean margin at rest.';
    else if (Math.abs(nearest.differenceDeg) < 1)
      summary =
        'About the same angular tipping margin as the illustrative ' +
        (nearest.id === 'can' ? 'soda can' : 'water bottle') +
        '.';
    else
      summary =
        'About ' +
        number(Math.abs(nearest.differenceDeg)) +
        '° ' +
        (nearest.differenceDeg > 0 ? 'more' : 'less') +
        ' lean than the illustrative ' +
        (nearest.id === 'can' ? 'soda can' : 'water bottle') +
        '.';
    return { valid: true, angleDeg, references: rows, nearest, summary, assumptions, meaning };
  }
  // Section coordinates: x points OUTWARD from the limiting supporting edge;
  // y points up from the TRUE support plane. The tipping edge is the origin.
  // Rotation toward that edge is [x cos(a)+y sin(a), -x sin(a)+y cos(a)].
  function section(balance, stability) {
    const center = balance?.center,
      weak = stability?.weakest,
      groundY = balance?.support?.y ?? 0;
    if (
      balance?.valid !== true ||
      balance.analysisMode === 'mass-only' ||
      stability?.valid !== true ||
      !Array.isArray(center) ||
      center.length !== 3 ||
      !center.every(Number.isFinite) ||
      !Array.isArray(weak?.direction) ||
      weak.direction.length !== 3 ||
      !weak.direction.every(Number.isFinite)
    )
      return { valid: false };
    const norm = Math.hypot(weak.direction[0], weak.direction[2]),
      distance = weak.edgeDistanceMm,
      height = center[1] - groundY;
    if (!(norm > EPS && Number.isFinite(distance) && distance > EPS && Number.isFinite(height) && height > EPS))
      return { valid: false };
    const outward = [weak.direction[0] / norm, weak.direction[2] / norm],
      pivot = [center[0] + outward[0] * distance, groundY, center[2] + outward[1] * distance],
      angleDeg = Math.atan2(distance, height) * DEG;
    return {
      valid: true,
      pivot,
      outward,
      edge: weak.edge?.map((p) => p.slice()) || null,
      distanceMm: distance,
      heightMm: height,
      angleDeg,
      angleRad: angleDeg / DEG,
      center: [-distance, height],
      centerAtTip: [0, Math.hypot(distance, height)],
      directionDeg: weak.angleDeg,
    };
  }
  function projectPoint(point, frame) {
    if (!frame?.valid || !Array.isArray(point) || point.length !== 3 || !point.every(Number.isFinite)) return null;
    return [
      (point[0] - frame.pivot[0]) * frame.outward[0] + (point[2] - frame.pivot[2]) * frame.outward[1],
      point[1] - frame.pivot[1],
    ];
  }
  function rotatePoint(point, angleDeg) {
    if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite) || !Number.isFinite(angleDeg))
      return null;
    const a = angleDeg / DEG,
      c = Math.cos(a),
      s = Math.sin(a);
    return [point[0] * c + point[1] * s, -point[0] * s + point[1] * c];
  }
  function reportText(angleDeg) {
    const result = compare(angleDeg),
      lines = ['FAMILIAR-OBJECT TILT COMPARISONS', meaning, assumptions];
    if (result.valid)
      lines.push('Sculpture weakest fixed-contact tilt: ' + number(angleDeg) + ' degrees.', result.summary);
    for (const r of references)
      lines.push(
        r.label + ': approximately ' + number(r.angleDeg) + ' degrees.',
        'Support diameter ' + r.supportDiameterMm + ' mm; assumed center-of-mass height ' + r.centerHeightMm + ' mm.',
        r.assumptions,
        r.source,
      );
    return lines.join('\n');
  }
  global.StabilityReferences = {
    references,
    assumptions,
    meaning,
    compare,
    section,
    projectPoint,
    rotatePoint,
    reportText,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.StabilityReferences;
})(typeof window === 'undefined' ? globalThis : window);

/* Read-only assembled analysis. The 3D scene and mass model are never rotated.
 * The SVG projects the source mesh geometry along the weakest supporting edge
 * and uses a convex silhouette for each physical part. Dimensions stay exact;
 * interior concavities and pocket surfaces are intentionally omitted.
 */
(function (global) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg',
    EPS = 1e-8;
  const C = {
    paper: '#f7f7f1',
    ink: '#24312d',
    muted: '#737e75',
    upright: '#879187',
    lean: '#8c467d',
    com: '#c77716',
    base: '#315448',
    ground: '#aeb7a9',
  };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const number = (n, d = 1) => (Number.isFinite(n) ? Number(n.toFixed(d)).toString() : '—');
  const significant = (n) => (Number.isFinite(n) ? Number(n.toPrecision(3)).toString() : '—');
  function convexHull(points) {
    const sorted = points.filter((p) => p.every(Number.isFinite)).sort((a, b) => a[0] - b[0] || a[1] - b[1]),
      unique = [];
    for (const p of sorted)
      if (
        !unique.length ||
        Math.abs(p[0] - unique[unique.length - 1][0]) + Math.abs(p[1] - unique[unique.length - 1][1]) > 1e-7
      )
        unique.push(p);
    if (unique.length < 3) return unique;
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
      lower = [],
      upper = [];
    for (const p of unique) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-8) lower.pop();
      lower.push(p);
    }
    for (let i = unique.length - 1; i >= 0; i--) {
      const p = unique[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-8) upper.pop();
      upper.push(p);
    }
    lower.pop();
    upper.pop();
    return lower.concat(upper);
  }
  function projectedParts(scene, frame) {
    const refs = global.StabilityReferences,
      parts = [];
    if (!refs || !frame?.valid) return parts;
    for (const mesh of scene?.meshes || []) {
      if (
        !mesh?.positions?.length ||
        mesh.parentId ||
        mesh.material?.kind === 'floor' ||
        mesh.material?.kind === 'decal' ||
        /engraving|wordmark|shim/i.test(mesh.id || '')
      )
        continue;
      const p = mesh.positions,
        a = mesh.matrix,
        o = mesh.offset || [0, 0, 0],
        points = [];
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i],
          y = p[i + 1],
          z = p[i + 2],
          world = a
            ? [
                a[0] * x + a[4] * y + a[8] * z + a[12] + o[0],
                a[1] * x + a[5] * y + a[9] * z + a[13] + o[1],
                a[2] * x + a[6] * y + a[10] * z + a[14] + o[2],
              ]
            : [x + o[0], y + o[1], z + o[2]];
        const q = refs.projectPoint(world, frame);
        if (q) points.push(q);
      }
      const hull = convexHull(points);
      if (hull.length >= 3)
        parts.push({
          id: mesh.id,
          label: mesh.label || mesh.id,
          base: /^base-/.test(mesh.id || ''),
          metal: mesh.material?.kind === 'metal',
          points: hull,
        });
    }
    return parts;
  }
  function create(options) {
    const { getState, getSettings, getScene, getBalance, getStability, formatDimension } = options,
      doc = global.document,
      root = $('assembled-analysis'),
      refs = global.StabilityReferences;
    if (!root || !refs)
      return {
        refresh() {},
        reportText() {
          return '';
        },
      };
    let fraction = 1,
      frame = null,
      parts = [],
      cachedScene = null,
      cachedKey = '',
      currentBalance = null,
      currentStability = null;
    const set = (id, text) => {
      const el = $(id);
      if (el) el.textContent = text;
    };
    const length = (x) => (Number.isFinite(x) ? formatDimension(x, 2) : '—');
    function force(n) {
      const units = getSettings()?.units;
      if (!Number.isFinite(n)) return '—';
      const nn = significant(n) + ' N',
        lb = significant(n / 4.4482216152605) + ' lbf';
      return units === 'in' ? lb + ' / ' + nn : units === 'both' ? nn + ' / ' + lb : nn;
    }
    function element(name, attrs, text) {
      const el = doc.createElementNS(NS, name);
      for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
      if (text !== undefined) el.textContent = text;
      return el;
    }
    function sketch() {
      const svg = $('aa-sketch');
      if (!svg) return;
      svg.replaceChildren();
      const valid = !!frame?.valid,
        angle = valid ? frame.angleDeg * fraction : 0;
      svg.append(
        element(
          'title',
          { id: 'aa-sketch-title' },
          valid ? 'Weakest-edge side sketch at ' + number(angle) + '° lean' : 'Tilt preview unavailable',
        ),
      );
      svg.append(
        element(
          'desc',
          { id: 'aa-sketch-desc' },
          valid
            ? 'Convex silhouettes of the assembled parts. Dashed gray outlines show upright geometry; purple outlines show the lean preview. The orange dot marks the center of mass. At ' +
                number(frame.angleDeg) +
                ' degrees, its vertical projection reaches the supporting edge.'
            : 'A valid assembly with a positive tipping margin is needed for the lean preview.',
        ),
      );
      if (!valid || !parts.length) {
        svg.append(
          element(
            'text',
            { x: 150, y: 103, 'text-anchor': 'middle', fill: C.muted, 'font-size': 12 },
            currentStability?.valid ? 'No positive lean margin' : 'Preview unavailable',
          ),
        );
        svg.append(
          element(
            'text',
            { x: 150, y: 123, 'text-anchor': 'middle', fill: C.muted, 'font-size': 10 },
            currentStability?.valid
              ? 'Check the support and center of mass.'
              : 'Resolve the geometry to see this sketch.',
          ),
        );
        return;
      }
      // Fit both the upright and limiting positions so the scale stays fixed while
      // moving the slider. The diagram's support plane is y=0 throughout.
      const all = parts
          .flatMap((p) =>
            p.points.flatMap((q) => {
              const angles = [0, frame.angleDeg],
                xExtreme = (Math.atan2(q[1], q[0]) * 180) / Math.PI,
                yExtreme = (Math.atan2(-q[0], q[1]) * 180) / Math.PI;
              for (const a of [xExtreme, yExtreme]) if (a > 0 && a < frame.angleDeg) angles.push(a);
              return angles.map((a) => refs.rotatePoint(q, a));
            }),
          )
          .concat([[0, 0], frame.center, frame.centerAtTip]),
        xs = all.map((p) => p[0]),
        ys = all.map((p) => p[1]);
      const minX = Math.min(...xs),
        maxX = Math.max(...xs),
        maxY = Math.max(...ys, 1),
        scale = Math.min(242 / Math.max(1, maxX - minX), 162 / maxY),
        centerX = (minX + maxX) / 2;
      const groundY = 190,
        toScreen = (p) => [150 + (p[0] - centerX) * scale, groundY - p[1] * scale],
        pivot = toScreen([0, 0]),
        pointString = (points) =>
          points
            .map((p) =>
              toScreen(p)
                .map((v) => number(v, 3))
                .join(','),
            )
            .join(' ');
      svg.append(element('line', { x1: 12, y1: groundY, x2: 288, y2: groundY, stroke: C.ground, 'stroke-width': 1 }));
      for (const p of parts)
        svg.append(
          element('polygon', {
            points: pointString(p.points),
            fill: 'none',
            stroke: C.upright,
            'stroke-width': 0.9,
            'stroke-dasharray': '3 3',
            'stroke-linejoin': 'round',
            opacity: 0.65,
          }),
        );
      for (const p of parts)
        svg.append(
          element('polygon', {
            points: pointString(p.points.map((q) => refs.rotatePoint(q, angle))),
            fill: p.base ? C.base : C.lean,
            'fill-opacity': p.base ? 0.13 : p.metal ? 0.06 : 0.1,
            stroke: p.base ? C.base : C.lean,
            'stroke-width': p.base ? 1.1 : 0.9,
            'stroke-linejoin': 'round',
            opacity: 0.95,
          }),
        );
      const com = toScreen(refs.rotatePoint(frame.center, angle)),
        uprightCom = toScreen(frame.center);
      svg.append(
        element('line', {
          x1: com[0],
          y1: com[1],
          x2: com[0],
          y2: groundY,
          stroke: C.com,
          'stroke-width': 1.2,
          'stroke-dasharray': '3 3',
        }),
      );
      svg.append(
        element('line', {
          x1: pivot[0],
          y1: groundY,
          x2: pivot[0],
          y2: Math.max(12, com[1] - 12),
          stroke: C.lean,
          'stroke-width': 0.8,
          'stroke-dasharray': '2 4',
          opacity: 0.45,
        }),
      );
      if (fraction > 0.025)
        svg.append(
          element('circle', {
            cx: uprightCom[0],
            cy: uprightCom[1],
            r: 2.2,
            fill: C.paper,
            stroke: C.upright,
            'stroke-width': 1,
          }),
        );
      svg.append(
        element('circle', { cx: com[0], cy: com[1], r: 3.7, fill: C.com, stroke: C.paper, 'stroke-width': 1.2 }),
      );
      svg.append(
        element('circle', { cx: pivot[0], cy: pivot[1], r: 3, fill: C.lean, stroke: C.paper, 'stroke-width': 1 }),
      );
      // A small orientation arc at the pivot measures lean from the vertical.
      const radius = 24,
        a = (angle * Math.PI) / 180,
        arcStart = [pivot[0], groundY - radius],
        arcEnd = [pivot[0] + radius * Math.sin(a), groundY - radius * Math.cos(a)];
      if (angle > 0.2) {
        svg.append(
          element('path', {
            d: 'M ' + arcStart.join(' ') + ' A ' + radius + ' ' + radius + ' 0 0 1 ' + arcEnd.join(' '),
            fill: 'none',
            stroke: C.lean,
            'stroke-width': 1.5,
          }),
        );
        svg.append(
          element('line', {
            x1: pivot[0],
            y1: groundY,
            x2: pivot[0] + 32 * Math.sin(a),
            y2: groundY - 32 * Math.cos(a),
            stroke: C.lean,
            'stroke-width': 1,
            opacity: 0.75,
          }),
        );
      }
      const angleLabelX = clamp(pivot[0] + 34, 45, 267);
      svg.append(
        element(
          'text',
          {
            x: angleLabelX,
            y: groundY - 23,
            fill: C.lean,
            'font-size': 11,
            'font-weight': 600,
            'text-anchor': 'middle',
          },
          number(angle) + '°',
        ),
      );
      svg.append(
        element(
          'text',
          { x: clamp(pivot[0], 47, 253), y: groundY + 17, fill: C.lean, 'font-size': 10, 'text-anchor': 'middle' },
          'Supporting edge',
        ),
      );
      svg.append(
        element(
          'text',
          { x: 150, y: 226, fill: C.muted, 'font-size': 9, 'text-anchor': 'middle' },
          fraction > 0.999 ? 'At the threshold: CoM lies over the edge' : 'Orange plumb line stays inside the support',
        ),
      );
    }
    function preview() {
      const valid = !!frame?.valid,
        angle = valid ? frame.angleDeg * fraction : 0,
        slider = $('aa-lean');
      if (slider) {
        slider.disabled = !valid;
        slider.max = valid ? String(frame.angleDeg) : '1';
        slider.value = valid ? String(angle) : '0';
        slider.setAttribute(
          'aria-valuetext',
          valid ? number(angle) + ' degrees of ' + number(frame.angleDeg) + ' degrees at tipping' : 'Unavailable',
        );
      }
      set('aa-lean-value', valid ? number(angle) + '° / ' + number(frame.angleDeg) + '°' : '—');
      if ($('aa-upright')) $('aa-upright').disabled = !valid;
      if ($('aa-critical')) $('aa-critical').disabled = !valid;
      if ($('aa-upright')) $('aa-upright').setAttribute('aria-pressed', String(valid && fraction < EPS));
      if ($('aa-critical')) $('aa-critical').setAttribute('aria-pressed', String(valid && fraction > 1 - EPS));
      sketch();
    }
    function comparisons(angleDeg) {
      const result = refs.compare(angleDeg),
        bars = $('aa-comparison-bars');
      if (!bars) return;
      bars.replaceChildren();
      const max = Math.max(45, Math.ceil((result.valid ? angleDeg : 0) / 15) * 15),
        rows = [
          { id: 'sculpture', label: 'This sculpture · weakest', angleDeg: result.valid ? angleDeg : null },
          ...refs.references,
        ];
      for (const row of rows) {
        const wrap = doc.createElement('div');
        wrap.className = 'aa-bar aa-bar-' + row.id;
        const label = doc.createElement('div');
        label.className = 'aa-bar-label';
        const text = doc.createElement('span');
        text.textContent = row.label;
        const value = doc.createElement('strong');
        value.textContent = Number.isFinite(row.angleDeg) ? '≈ ' + number(row.angleDeg) + '°' : '—';
        label.append(text, value);
        const track = doc.createElement('div');
        track.className = 'aa-bar-track';
        track.setAttribute('aria-hidden', 'true');
        const fill = doc.createElement('div');
        fill.className = 'aa-bar-fill';
        fill.style.width = (Number.isFinite(row.angleDeg) ? clamp(row.angleDeg / max, 0, 1) * 100 : 0) + '%';
        track.append(fill);
        wrap.append(label, track);
        bars.append(wrap);
      }
      set('aa-axis-max', number(max, 0) + '°');
      set(
        'aa-comparison-summary',
        result.valid ? result.summary : 'Reference angles are shown while the sculpture estimate is unavailable.',
      );
    }
    function refresh() {
      const state = getState(),
        active = state?.logo === 'rp' && state?.view === 'stability';
      root.hidden = !active;
      if (!active) return;
      const b = getBalance(),
        s = getStability(),
        scene = getScene();
      currentBalance = b;
      currentStability = s;
      const valid = b?.valid === true && s?.valid === true && Number.isFinite(s.idealTiltDeg),
        positive = valid && b.minEdgeMm > EPS;
      root.dataset.status = !valid ? 'unavailable' : positive ? 'valid' : 'unstable';
      set('aa-angle', valid ? '≈ ' + number(s.idealTiltDeg) + '°' : '—');
      set(
        'aa-status',
        !valid
          ? 'The tilt estimate needs valid geometry and a supporting footprint.'
          : positive
            ? 'The center of mass reaches the weakest supporting edge at this lean.'
            : b.minEdgeMm < 0
              ? 'The center of mass is already outside the support boundary.'
              : 'The center of mass is on the support boundary; there is no positive lean margin.',
      );
      frame = refs.section(b, s);
      const key = frame.valid ? JSON.stringify([frame.pivot, frame.outward, frame.angleDeg]) : 'invalid';
      if (scene !== cachedScene || key !== cachedKey) {
        parts = frame.valid ? projectedParts(scene, frame) : [];
        cachedScene = scene;
        cachedKey = key;
      }
      preview();
      comparisons(valid ? s.idealTiltDeg : null);
      set('aa-force', valid ? '≈ ' + force(s.weakest?.tipForceN) : '—');
      set(
        'aa-push-height',
        Number.isFinite(s?.pushHeightMm)
          ? 'At ' + length(s.pushHeightMm) + ' above the support surface.'
          : 'Choose a valid push height in Balance & tipping.',
      );
      set('aa-mass', Number.isFinite(b?.massG) ? '≈ ' + significant(b.massG) + ' g' : '—');
      set('aa-height', length(b?.heightMm));
      set('aa-margin', length(b?.minEdgeMm));
      const angle = s?.weakest?.angleDeg;
      const direction = Number.isFinite(angle)
        ? angle < 45 || angle >= 315
          ? 'Front'
          : angle < 135
            ? 'Right'
            : angle < 225
              ? 'Rear'
              : 'Left'
        : null;
      set('aa-direction', direction ? direction + ' · ' + number(angle) + '°' : '—');
      const sliding = Number.isFinite(s?.slidingForceN),
        tip = s?.weakest?.tipForceN;
      set(
        'aa-friction-note',
        !valid
          ? 'Motion estimates are unavailable until the geometry is valid.'
          : sliding
            ? s.slidingForceN < tip - EPS
              ? 'With the chosen friction, sliding is predicted before weakest-direction tipping.'
              : 'With the chosen friction, the weakest-direction tipping threshold is at or below the sliding threshold.'
            : 'Friction is unknown; sliding may happen first.',
      );
      return {
        active: true,
        valid,
        positive,
        angleDeg: valid ? s.idealTiltDeg : null,
        previewAngleDeg: frame.valid ? frame.angleDeg * fraction : null,
        parts: parts.length,
      };
    }
    $('aa-lean')?.addEventListener('input', () => {
      if (!frame?.valid) return;
      const value = Number($('aa-lean').value);
      if (Number.isFinite(value)) {
        fraction = clamp(value / frame.angleDeg, 0, 1);
        preview();
      }
    });
    $('aa-upright')?.addEventListener('click', () => {
      fraction = 0;
      preview();
    });
    $('aa-critical')?.addEventListener('click', () => {
      fraction = 1;
      preview();
    });
    function reportText() {
      const b = getBalance(),
        s = getStability();
      if (getState()?.logo !== 'rp') return '';
      return (
        refs.reportText(b?.valid === true && s?.valid === true ? s.idealTiltDeg : NaN) +
        '\n\nSketch: convex side silhouettes of the assembled parts, viewed along the weakest supporting edge. The true support plane is used. Lean preview does not change the physical model.'
      );
    }
    return {
      refresh,
      reportText,
      getPreview: () => ({
        fraction,
        angleDeg: frame?.valid ? frame.angleDeg * fraction : null,
        frame,
        parts: parts.length,
      }),
    };
  }
  global.AssembledAnalysis = { create, convexHull, projectedParts };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.AssembledAnalysis;
})(typeof window === 'undefined' ? globalThis : window);

/* Nominal base-shim stock and cutting controls. Presentation has no mass effect. */
(function (global) {
  'use strict';
  const f = (n, d = 4) => Number(n.toFixed(d)).toString();
  function create({ getState, getSettings, getScene, onSettings, onExplode, onDownload, formatDimension }) {
    let latest = null;
    const presets = global.BaseShims.stockPresets;
    const selector = $('shim-stock');
    if (selector) {
      for (const unit of ['mm', 'in']) {
        const group = document.createElement('optgroup');
        group.label = unit === 'mm' ? 'Metric stock' : 'Inch stock';
        for (const stock of presets.filter((p) => p.unit === unit)) {
          const option = document.createElement('option');
          option.value = stock.id;
          option.textContent =
            stock.label +
            ' · ' +
            (unit === 'mm' ? f(stock.thicknessMm / 25.4, 6) + ' in' : f(stock.thicknessMm, 4) + ' mm');
          group.appendChild(option);
        }
        selector.appendChild(group);
      }
      const custom = document.createElement('option');
      custom.value = 'custom';
      custom.textContent = 'Custom exact thickness';
      selector.appendChild(custom);
      selector.addEventListener('change', () => {
        const stock = presets.find((p) => p.id === selector.value);
        if (stock) onSettings({ shimThicknessMm: stock.thicknessMm });
        else $('shim-thickness')?.focus();
      });
    }
    const exact = $('shim-thickness');
    exact?.addEventListener('change', () => {
      const raw = exact.value.trim(),
        value = raw === '' ? NaN : Number(raw) * (getSettings().units === 'in' ? 25.4 : 1);
      if (!Number.isFinite(value) || value < 0.001 || value > 5) {
        refresh();
        if ($('shim-status'))
          $('shim-status').textContent =
            'Use an actual sheet thickness from ' + formatDimension(0.001, 6) + ' to ' + formatDimension(5, 4) + '.';
        return;
      }
      onSettings({ shimThicknessMm: value });
    });
    for (const button of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-shim-enabled]')))
      button.addEventListener('click', () => onSettings({ shimEnabled: button.dataset.shimEnabled === 'true' }));
    $('shim-explode')?.addEventListener('click', () => onExplode());
    $('shim-export')?.addEventListener('click', () => onDownload(reportText(), 'rp_shim_cut_list.txt'));
    function refresh() {
      const s = getState(),
        a = getSettings(),
        p = global.BaseShims.plan(s, a);
      latest = p;
      const scene = getScene();
      if (scene) {
        scene.info.shims = p;
      }
      const enabled = a.shimEnabled !== false,
        thickness = a.shimThicknessMm ?? 0.05,
        inch = a.units === 'in';
      for (const button of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-shim-enabled]')))
        button.setAttribute('aria-pressed', String((button.dataset.shimEnabled === 'true') === enabled));
      if ($('shim-stock-controls')) $('shim-stock-controls').hidden = !enabled;
      if (selector) selector.value = presets.find((q) => Math.abs(q.thicknessMm - thickness) < 1e-10)?.id || 'custom';
      if (exact) {
        exact.value = String(Number((thickness / (inch ? 25.4 : 1)).toPrecision(10)));
        exact.min = String(0.001 / (inch ? 25.4 : 1));
        exact.max = String(5 / (inch ? 25.4 : 1));
      }
      if ($('shim-thickness-unit')) $('shim-thickness-unit').textContent = inch ? 'in' : 'mm';
      if ($('shim-thickness-equivalent'))
        $('shim-thickness-equivalent').textContent =
          'Stock: ' +
          f(thickness, 6) +
          ' mm = ' +
          f(thickness / 25.4, 8) +
          ' in. Inch and metric presets retain their exact values.';
      if ($('show-shims')) $('show-shims').checked = a.showShims !== false;
      const count = $('shim-count'),
        summary = $('shim-summary'),
        body = $('shim-cuts');
      if (count)
        count.textContent = !p.supported
          ? 'No base shims'
          : !p.valid
            ? 'Plan unavailable'
            : p.status === 'disabled'
              ? '0 pieces planned'
              : p.totalPieces + ' pieces estimated';
      if (summary)
        summary.textContent =
          p.valid && p.totalPieces
            ? p.stacks.length +
              ' pad stacks at ' +
              p.stationCount +
              ' covered-rail station' +
              (p.stationCount === 1 ? '' : 's') +
              '.'
            : p.status === 'disabled'
              ? 'For a snug, centered dry fit.'
              : p.status === 'no-shims'
                ? 'Both nominal fit allowances are zero.'
                : p.status === 'stock-too-thick'
                  ? 'No whole layer fits the current gaps.'
                  : 'Based on the removable base only.';
      if (body) {
        body.replaceChildren();
        for (const g of p.groups) {
          const tr = document.createElement('tr'),
            label = document.createElement('td'),
            name = document.createElement('strong'),
            size = document.createElement('span');
          name.textContent = g.label;
          size.className = 'cut-size';
          size.textContent = formatDimension(g.cutLengthMm, 4) + ' × ' + formatDimension(g.cutWidthMm, 4);
          label.append(name, size);
          tr.appendChild(label);
          for (const value of [g.layersPerStation + ' × ' + p.stationCount, String(g.quantity)]) {
            const td = document.createElement('td');
            td.textContent = value;
            tr.appendChild(td);
          }
          body.appendChild(tr);
        }
        if (!p.groups.length) {
          const tr = document.createElement('tr'),
            td = document.createElement('td');
          td.colSpan = 3;
          td.textContent =
            p.status === 'disabled'
              ? 'No cutting list while shims are turned off.'
              : p.notes[0] || 'No covered-rail plan is available.';
          tr.appendChild(td);
          body.appendChild(tr);
        }
      }
      const side = p.groups.find((g) => g.id === 'front'),
        vertical = p.groups.find((g) => g.id === 'top'),
        residual = $('shim-residual');
      if (residual)
        residual.textContent =
          side && vertical
            ? 'Remaining gap after these stacks: ' +
              formatDimension(side.residualMm, 5) +
              ' at each side; ' +
              formatDimension(vertical.residualMm, 5) +
              ' above and below. Net stock area ' +
              (inch ? f(p.totalAreaMm2 / 645.16, 3) + ' in²' : f(p.totalAreaMm2 / 100, 2) + ' cm²') +
              ' before waste or spares.'
            : p.status === 'disabled'
              ? 'Design gaps remain ' +
                formatDimension(s.clearance, 5) +
                ' at each side and ' +
                formatDimension(s.depthAllowance / 2, 5) +
                ' above/below. This choice does not alter the pockets.'
              : '';
      let status;
      if (!p.valid) status = p.notes.join(' ');
      else if (p.status === 'disabled')
        status =
          'No shims are assumed. Confirm the rail is snug and the upper and lower wood meet without rocking; the rigid stability estimate does not check joint looseness.';
      else if (p.status === 'stock-too-thick')
        status =
          'This stock is too thick for every gap. Zero pieces here means the stock cannot fit, not that the clearance is gone.';
      else if (p.status === 'no-shims')
        status = 'No nominal gap to fill. Actual cut accuracy still determines the fit.';
      else
        status =
          'Planning allowance only; dry-fit before cutting. ' +
          (p.hasResidual
            ? 'This stock does not fill every gap; do not round up and force the seam closed.'
            : 'The nominal gaps match whole layers of this stock.');
      if (p.valid && p.stationCount === 1) status += ' Only one pad station fits; review the joint fit.';
      if (p.maxLayersPerStack > 4) status += ' Thick stacks may be easier to fit with fewer layers of suitable stock.';
      if (s.baseScrews === false && enabled) status += ' Base fasteners are off; shims are not fasteners.';
      if ($('shim-status')) {
        $('shim-status').textContent = status;
        $('shim-status').classList.toggle(
          'has-risk',
          !p.valid || p.status === 'stock-too-thick' || (enabled && p.hasResidual),
        );
      }
      if ($('shim-export')) $('shim-export').disabled = !p.supported;
      const legend = $('shim-stage-legend'),
        show =
          s.logo === 'rp' &&
          s.view === 'exploded' &&
          s.explode > 0 &&
          a.showShims !== false &&
          s.showBase !== false &&
          p.valid &&
          p.totalPieces > 0;
      if (legend) {
        legend.hidden = !show;
        if (show) {
          $('shim-stage-count').textContent = p.totalPieces + ' pieces · ' + p.stacks.length + ' stacks';
          $('shim-stage-note').textContent = 'Blue = base shims. Real thickness; layers spread apart for visibility.';
        }
      }
      return p;
    }
    function reportText() {
      const s = getState(),
        a = getSettings(),
        p = global.BaseShims.plan(s, a),
        lines = [
          'LOGO WORKSHOP — BASE SHIM CUTTING ESTIMATE',
          '',
          global.BaseShims.basis,
          'Status: ' + p.status,
          'Stock thickness: ' + f(p.stockThicknessMm, 6) + ' mm = ' + f(p.stockThicknessMm / 25.4, 8) + ' in',
          'Pieces planned: ' + p.totalPieces,
          '',
        ];
      if (!p.supported) return lines.concat(p.notes).join('\n');
      lines.push(
        'Nominal side gap, each: ' + f(s.clearance, 6) + ' mm',
        'Nominal vertical gap, each: ' + f(s.depthAllowance / 2, 6) + ' mm',
        '',
        'Location | cut length mm | cut width mm | layers per station | stations | pieces | filled mm | remaining gap mm',
      );
      for (const g of p.groups)
        lines.push(
          [
            g.label,
            f(g.cutLengthMm, 5),
            f(g.cutWidthMm, 5),
            g.layersPerStation,
            p.stationCount,
            g.quantity,
            f(g.filledMm, 6),
            f(g.residualMm, 6),
          ].join(' | '),
        );
      lines.push('', 'Stations, from model x-origin:');
      for (const station of p.stations) lines.push(station.label + ': x = ' + f(station.xMm, 5) + ' mm');
      lines.push(
        '',
        'Net sheet area: ' + f(p.totalAreaMm2, 3) + ' mm² (excludes waste, kerf and spares).',
        'No shims planned for glued logo pieces.',
        'Fitted shim mass is excluded from the balance estimate.',
        'Choosing no shims does not remove the model’s nominal gaps.',
        '',
        ...p.notes,
        '',
        'Thickness examples: ' + global.BaseShims.source,
      );
      return lines.join('\n');
    }
    refresh();
    return { refresh, reportText, getPlan: () => latest };
  }
  global.ShimPanel = { create };
})(typeof window === 'undefined' ? globalThis : window);

/* Batch fabrication UI. Snapshots and inventory use millimetres. */
(function (global) {
  'use strict';
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const number = (v, d, min, max) =>
    v == null || (typeof v === 'string' && !v.trim())
      ? d
      : Number.isFinite(Number(v))
        ? Math.max(min, Math.min(max, Number(v)))
        : d;
  const cleanName = (v, d) =>
    String(v || d)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .trim()
      .slice(0, 70) || d;
  const defaults = {
    preserveOffcuts: true,
    offcutMinLengthMm: 50.8,
    offcutMinWidthMm: 25.4,
    offcutTrimMm: 3,
    grainAligned: true,
    woodGapMm: 6,
    woodMarginMm: 10,
    metalGapMm: 3,
    metalMarginMm: 5,
    maxTrials: 6,
    includeMetal: true,
    includeShims: false,
    inventoryUnits: 'in',
    legacySpacingPreserved: false,
  };
  /** @type {Array<[string, string, number]>} */
  const spacingControls = [
    ['fab-gap', 'woodGapMm', 30],
    ['fab-margin', 'woodMarginMm', 50],
    ['fab-metal-gap', 'metalGapMm', 30],
    ['fab-metal-margin', 'metalMarginMm', 50],
    ['fab-offcut-length', 'offcutMinLengthMm', 1000],
    ['fab-offcut-width', 'offcutMinWidthMm', 1000],
    ['fab-offcut-trim', 'offcutTrimMm', 50],
  ];
  function create(options) {
    const dialog = /** @type {HTMLDialogElement} */ ($('fabrication-dialog'));
    let inventory = copy(global.FabricationStock.inventory),
      batch = [],
      settings = { ...defaults },
      result = null,
      files = null,
      busy = false,
      cancelled = false,
      serial = 0,
      generation = 0,
      cutLedger = { version: 1, nextSequence: 1, entries: [] },
      plannerRun = 0,
      plannerBusy = false,
      plannerResult = null,
      plannerSignature = null,
      appliedUndo = null,
      appliedSignature = null;
    const materials = Object.entries(global.LogoModel.woods)
      .map(([key, value]) => ({ key, label: value.label }))
      .concat([
        { key: 'steel', label: 'Steel' },
        { key: 'aluminum', label: 'Aluminum' },
        { key: 'shim-stock', label: 'Shim stock (identify material)' },
      ]);
    const materialName = (key) => materials.find((m) => m.key === key)?.label || key;
    const dim = (mm) =>
      settings.inventoryUnits === 'in' ? Number((mm / 25.4).toFixed(5)) + ' in' : Number(mm.toFixed(3)) + ' mm';
    const displayValue = (mm) => Number((mm / (settings.inventoryUnits === 'in' ? 25.4 : 1)).toFixed(6));
    const element = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    function status(text, tone = '') {
      const node = $('fab-status');
      node.textContent = text;
      node.dataset.tone = tone;
    }
    function setBusy(value) {
      busy = value;
      dialog.dataset.busy = String(value);
      $('fab-pack').disabled = value || !batch.length;
      $('fab-cancel').hidden = !value;
      $('fab-progress').hidden = !value;
      $('fab-download').disabled = value || !files;
    }
    function invalidate(message) {
      invalidatePlanner();
      generation++;
      cancelled = true;
      result = null;
      files = null;
      setBusy(false);
      $('fab-download').disabled = true;
      $('fab-download').textContent = 'Download Lab64 ZIP';
      for (const id of [
        'fab-summary',
        'fab-board-panel',
        'fab-unplaced-panel',
        'fab-warnings-panel',
        'fab-readiness',
        'fab-cut-panel',
      ])
        $(id).hidden = true;
      $('fab-empty').hidden = false;
      status(
        message ||
          (batch.length
            ? 'Ready to pack. Changes are applied when you pack the batch.'
            : 'Add a design to build a layout.'),
      );
      renderHistory();
    }
    function settingsFromInputs() {
      settings = {
        ...settings,
        preserveOffcuts: $('fab-offcuts').checked,
        grainAligned: $('fab-grain').checked,
        maxTrials: [3, 6, 8].includes(Number($('fab-effort').value)) ? Number($('fab-effort').value) : 6,
        includeMetal: $('fab-metal').checked,
        includeShims: $('fab-shims').checked,
      };
      for (const [id, key, max] of spacingControls) {
        settings[key] = number(
          $(id).value,
          settings[key],
          key === 'offcutTrimMm' ? 0 : key.startsWith('offcutMin') ? 5 : 0.1,
          max,
        );
        $(id).value = settings[key];
      }
      $('fab-grain-note').textContent = settings.grainAligned
        ? 'Uses each part’s assembled grain direction. Parts may turn 180°. This aligns direction, not a continuous grain pattern across pieces.'
        : 'Parts can turn independently for tighter packing. Their visible grain directions may differ after assembly.';
      renderSpacingNotice();
    }
    function renderSpacingNotice() {
      $('fab-spacing-legacy').hidden = !settings.legacySpacingPreserved;
      $('fab-spacing-legacy-text').textContent =
        'Earlier setup spacing retained: wood ' +
        settings.woodGapMm +
        ' mm gap / ' +
        settings.woodMarginMm +
        ' mm edge; metal ' +
        settings.metalGapMm +
        ' mm gap / ' +
        settings.metalMarginMm +
        ' mm edge. Current defaults are wood 6 / 10 mm and metal 3 / 5 mm.';
      $('fab-spacing-defaults').textContent =
        settings.woodGapMm <= defaults.woodGapMm &&
        settings.woodMarginMm <= defaults.woodMarginMm &&
        (settings.woodGapMm < defaults.woodGapMm || settings.woodMarginMm < defaults.woodMarginMm)
          ? 'Use roomier defaults'
          : 'Use current defaults';
    }
    function syncSettings() {
      $('fab-offcuts').checked = settings.preserveOffcuts;
      $('fab-grain').checked = settings.grainAligned;
      for (const [id, key] of spacingControls) $(id).value = settings[key];
      $('fab-effort').value = String(settings.maxTrials);
      $('fab-metal').checked = settings.includeMetal;
      $('fab-shims').checked = settings.includeShims;
      for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-fab-units]')))
        b.setAttribute('aria-pressed', String(b.dataset.fabUnits === settings.inventoryUnits));
      settingsFromInputs();
    }
    function renderBatch() {
      const parent = $('fab-batch');
      parent.replaceChildren();
      for (const item of batch) {
        const row = element('div', 'fab-batch-card'),
          text = element('div');
        text.append(
          element('strong', null, item.name),
          element(
            'small',
            null,
            (item.state.logo === 'motrpac' ? 'MoTrPAC' : 'RP') +
              ' · ' +
              dim(item.state.width) +
              ' wide · ' +
              materialName(item.state.woodType) +
              ' · grain ' +
              Number(item.state.grain).toFixed(1) +
              '°',
          ),
        );
        const qty = element('input');
        qty.type = 'number';
        qty.min = '1';
        qty.max = '100';
        qty.step = '1';
        qty.value = item.quantity;
        qty.setAttribute('aria-label', 'Copies of ' + item.name);
        qty.addEventListener('change', () => {
          item.quantity = Math.round(number(qty.value, 1, 1, 100));
          qty.value = item.quantity;
          invalidate();
          renderBatch();
        });
        const remove = element('button', 'fab-remove', '×');
        remove.type = 'button';
        remove.setAttribute('aria-label', 'Remove ' + item.name);
        remove.addEventListener('click', () => {
          batch = batch.filter((b) => b.id !== item.id);
          invalidate();
          renderBatch();
        });
        row.append(text, qty, remove);
        parent.appendChild(row);
      }
      const copies = batch.reduce((n, b) => n + b.quantity, 0);
      $('fab-batch-note').textContent = batch.length
        ? batch.length +
          ' design' +
          (batch.length === 1 ? '' : 's') +
          ' · ' +
          copies +
          ' total cop' +
          (copies === 1 ? 'y' : 'ies') +
          '. Snapshots stay unchanged when you edit the model.'
        : 'No designs added yet.';
      $('fab-pack').disabled = busy || !batch.length;
    }
    function renderStock() {
      const parent = $('fab-stock-rows');
      parent.replaceChildren();
      for (const row of inventory) {
        const tr = element('tr'),
          species = element('select');
        species.setAttribute('aria-label', 'Stock material');
        for (const item of materials) {
          const opt = element('option', null, item.label);
          opt.value = item.key;
          species.appendChild(opt);
        }
        species.value = row.materialKey;
        species.addEventListener('change', () => {
          row.materialKey = species.value;
          invalidate();
        });
        const cell = element('td');
        cell.appendChild(species);
        if (row.kind === 'offcut' || row.provenance) {
          const hint = element(
            'small',
            'fab-stock-source',
            row.measurementStatus === 'measured' ? 'Measured offcut' : 'Offcut',
          );
          hint.title = row.source || 'Recovered stock';
          cell.appendChild(hint);
        }
        tr.appendChild(cell);
        for (const [key, label] of [
          ['thicknessMm', 'thickness'],
          ['widthMm', 'width'],
          ['lengthMm', 'length'],
          ['quantity', 'quantity'],
        ]) {
          const td = element('td'),
            input = element('input');
          input.type = 'number';
          input.min = key === 'quantity' ? '0' : '0.0001';
          input.step = key === 'quantity' ? '1' : 'any';
          input.value = key === 'quantity' ? row[key] : displayValue(row[key]);
          input.setAttribute(
            'aria-label',
            materialName(row.materialKey) +
              ' stock ' +
              label +
              ' ' +
              (key === 'quantity' ? '' : settings.inventoryUnits),
          );
          input.addEventListener('change', () => {
            const v = Number(input.value);
            if (input.value.trim() === '' || !Number.isFinite(v) || v < (key === 'quantity' ? 0 : 0.0001)) {
              input.value = key === 'quantity' ? row[key] : displayValue(row[key]);
              status('Use a positive measured dimension or a whole stock count.', 'error');
              return;
            }
            row[key] =
              key === 'quantity' ? Math.min(10000, Math.floor(v)) : v * (settings.inventoryUnits === 'in' ? 25.4 : 1);
            input.value = key === 'quantity' ? row[key] : displayValue(row[key]);
            invalidate();
            updateStockCount();
          });
          td.appendChild(input);
          tr.appendChild(td);
        }
        const grain = element('select');
        for (const [value, label] of [
          ['length', 'Length'],
          ['width', 'Width'],
        ]) {
          const opt = element('option', null, label);
          opt.value = value;
          grain.appendChild(opt);
        }
        grain.value = row.grainAxis;
        grain.setAttribute('aria-label', 'Grain runs along stock');
        grain.addEventListener('change', () => {
          row.grainAxis = grain.value;
          invalidate();
        });
        const grainCell = element('td');
        grainCell.appendChild(grain);
        tr.appendChild(grainCell);
        const remove = element('button', 'fab-remove', '×');
        remove.type = 'button';
        remove.setAttribute('aria-label', 'Remove stock row');
        remove.addEventListener('click', () => {
          inventory = inventory.filter((s) => s.id !== row.id);
          invalidate();
          renderStock();
        });
        const removeCell = element('td');
        removeCell.appendChild(remove);
        tr.appendChild(removeCell);
        parent.appendChild(tr);
      }
      updateStockCount();
      renderHistory();
    }
    function updateStockCount() {
      $('fab-stock-count').textContent = inventory.reduce((n, r) => n + r.quantity, 0) + ' boards / sheets';
    }
    function addCurrent() {
      if (batch.length >= 30) {
        status('Use up to 30 design variants per batch.', 'error');
        return null;
      }
      try {
        options.prepare?.();
        const state = copy(options.getState());
        if (!options.getScene?.()) throw new Error('Resolve the model error before adding this design.');
        const item = {
          id: 'design-' + ++serial,
          name: cleanName($('fab-design-name').value, state.logo === 'motrpac' ? 'MoTrPAC study' : 'RP study'),
          quantity: Math.round(number($('fab-design-copies').value, 1, 1, 100)),
          state,
          shimSettings: copy(options.getShimSettings?.() || {}),
          wordmark: options.captureWordmark?.() || null,
        };
        batch.push(item);
        invalidate('Design snapshot added. Pack the batch when you are ready.');
        renderBatch();
        return copy(item);
      } catch (error) {
        status(error.message, 'error');
        return null;
      }
    }
    function exportOptions() {
      return {
        batch: copy(batch),
        settings: copy(settings),
        inventory: copy(inventory),
        secondaryFlipAxis: 'x',
        warnings: result?.fabricationWarnings || [],
      };
    }
    function renderResult() {
      if (!result) return;
      const boards = result.boards || [],
        unplaced = result.unplaced || [],
        stats = result.stats || {};
      $('fab-empty').hidden = !!boards.length;
      $('fab-summary').hidden = false;
      $('fab-summary').replaceChildren();
      const utilization = stats.boardAreaMm2 ? (100 * stats.partAreaMm2) / stats.boardAreaMm2 : 0;
      for (const [value, label] of [
        [String(boards.length), 'boards / sheets used'],
        [stats.placedParts + '/' + stats.requestedParts, 'parts placed'],
        [utilization.toFixed(1) + '%', 'part area / stock area'],
      ]) {
        const box = element('div');
        box.append(element('strong', null, value), element('span', null, label));
        $('fab-summary').appendChild(box);
      }
      $('fab-board-panel').hidden = !boards.length;
      const select = $('fab-board-select');
      select.replaceChildren();
      boards.forEach((board, i) => {
        const opt = element(
          'option',
          null,
          i +
            1 +
            '. ' +
            materialName(board.materialKey) +
            ' · ' +
            dim(board.thicknessMm) +
            ' · ' +
            board.placements.length +
            ' parts',
        );
        opt.value = String(i);
        select.appendChild(opt);
      });
      select.value = '0';
      renderBoard();
      $('fab-unplaced-panel').hidden = !unplaced.length;
      $('fab-unplaced').replaceChildren();
      const groups = new Map();
      for (const u of unplaced) {
        const p = u.part,
          key = [p.designId, p.sourcePartId, p.materialKey, p.thicknessMm, u.reason].join('|');
        if (!groups.has(key)) groups.set(key, { part: p, count: 0, message: u.message || u.reason });
        groups.get(key).count++;
      }
      for (const g of groups.values()) {
        const row = element('div', 'fab-unplaced-row');
        row.append(
          element('strong', null, g.count + ' × ' + g.part.label + ' · ' + g.part.designLabel),
          element(
            'span',
            null,
            materialName(g.part.materialKey) + ' · ' + dim(g.part.thicknessMm) + ' thick. ' + g.message,
          ),
        );
        $('fab-unplaced').appendChild(row);
      }
      const notes = [
        ...(result.fabricationWarnings || []),
        ...(result.warnings || []),
        'Best layout found across several placement orders and rotations; this is not a guarantee of the mathematical optimum.',
      ];
      if (!settings.includeMetal)
        notes.push('Metal is excluded from this batch. A complete wood set still needs its metal insert.');
      if (settings.includeShims)
        notes.push(
          'Shim quantities are nominal dry-fit estimates for the base joint. Identify the shim material and verify its thickness before cutting.',
        );
      if (boards.some((b) => b.placements.some((p) => p.part.operations.some((o) => o.side === 'secondary'))))
        notes.push(
          'Secondary-face files require a registered whole-board flip. Keep the same physical origin and hold freed parts in a fixture, or finish secondary work before through-cutting.',
        );
      $('fab-warnings').replaceChildren();
      for (const note of [...new Set(notes)]) $('fab-warnings').appendChild(element('li', null, note));
      $('fab-warnings-panel').hidden = !notes.length;
      const setText =
        (stats.assembliesComplete || 0) +
        '/' +
        (stats.assembliesRequested || 0) +
        ' cop' +
        ((stats.assembliesRequested || 0) === 1 ? 'y has' : 'ies have') +
        ' every selected part placed.';
      if (unplaced.length) {
        status(
          'Partial layout: ' +
            stats.placedParts +
            ' of ' +
            stats.requestedParts +
            ' parts placed. ' +
            setText +
            ' Missing parts are listed and included as separate templates.',
          'warning',
        );
        $('fab-download').textContent = 'Download partial ZIP';
      } else {
        status(
          'Layout ready. ' +
            setText +
            (stats.timedOut ? ' Search time limit reached; this is the best valid layout found.' : ''),
          'success',
        );
        $('fab-download').textContent = 'Download Lab64 ZIP';
      }
      $('fab-download').disabled = !files;
      renderReadiness();
      renderCutPanel();
    }
    function renderBoard() {
      if (!result?.boards?.length) return;
      const index = Math.max(0, Math.min(result.boards.length - 1, Number($('fab-board-select').value) || 0)),
        board = result.boards[index],
        entry = files?.manifest?.boards?.[index],
        map = entry && files.find((f) => f.name === entry.previewFile);
      $('fab-board-preview').innerHTML = map?.text || '';
      $('fab-board-meta').textContent =
        dim(board.lengthMm) +
        ' × ' +
        dim(board.widthMm) +
        ' · ' +
        dim(board.thicknessMm) +
        ' thick · ' +
        (board.utilization * 100).toFixed(1) +
        '% part area · grain along ' +
        board.grainAxis +
        '. Board ' +
        board.stockOrdinal +
        ' from this stock row.' +
        (Number.isFinite(board.partGapMm)
          ? ' ' + board.partGapMm + ' mm between parts; ' + board.edgeMarginMm + ' mm edge margin.'
          : '') +
        (board.stockRotationDeg === 90 ? ' Stock turned 90° to fit the machine page.' : '');
      const remnants = board.reusableOffcuts || [];
      const remnantBox = $('fab-remnant-list');
      remnantBox.hidden = !remnants.length;
      remnantBox.textContent = remnants.length
        ? 'Estimated reusable rectangles: ' +
          remnants.map((r) => dim(r.lengthMm) + ' × ' + dim(r.widthMm)).join('; ') +
          '. Green guides are preview-only. Confirm usable dimensions after cutting.'
        : '';
      $('fab-part-key').replaceChildren();
      board.placements.forEach((pl, i) => {
        const row = element('div', 'fab-part-row');
        row.append(
          element('b', null, String(i + 1)),
          element('span', null, pl.part.label + ' · ' + pl.part.designLabel + ' / copy ' + pl.part.copyIndex),
        );
        $('fab-part-key').appendChild(row);
      });
    }
    async function pack() {
      if (busy || plannerBusy) return null;
      if (!batch.length) {
        status('Add at least one design before packing.', 'error');
        return null;
      }
      settingsFromInputs();
      invalidate();
      cancelled = false;
      const job = ++generation;
      setBusy(true);
      status('Preparing the exact part contours…');
      $('fab-progress').max = String(settings.maxTrials);
      $('fab-progress').value = String(0);
      try {
        const parts = [],
          warnings = [];
        let totalCopies = 0;
        for (const item of batch) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          if (cancelled || job !== generation) throw new Error('Search cancelled.');
          totalCopies += item.quantity;
          if (totalCopies > 200) throw new Error('This batch exceeds 200 copies. Split it into smaller batches.');
          status('Preparing ' + item.name + '…');
          const extraction = global.FabricationGeometry.extract(item.state, {
            includeMetal: settings.includeMetal,
            includeShims: settings.includeShims,
            shimSettings: item.shimSettings,
            wordmark: item.wordmark,
          });
          if (!extraction.valid) throw new Error(item.name + ': ' + extraction.errors.join(' '));
          warnings.push(...extraction.warnings.map((w) => item.name + ': ' + w));
          for (let c = 1; c <= item.quantity; c++)
            for (const part of extraction.parts)
              parts.push({
                ...part,
                id: item.id + '-c' + c + '-' + part.id,
                sourcePartId: part.id,
                assemblyId: item.id + '-copy-' + c,
                designId: item.id,
                designLabel: item.name,
                copyIndex: c,
                quantity: 1,
              });
          if (parts.length > 2000)
            throw new Error('This batch exceeds 2,000 individual parts. Split it into smaller batches.');
        }
        const stock = inventory.flatMap((row) => {
          const wood = !!global.LogoModel.woods[row.materialKey],
            fits = (length, width) => length <= 1219.2 + 1e-6 && width <= 609.6 + 1e-6;
          if (!wood || row.quantity === 0 || fits(row.lengthMm, row.widthMm)) return [{ ...row }];
          if (fits(row.widthMm, row.lengthMm)) {
            warnings.push(
              'Stock ' +
                row.id +
                ' is turned 90° on the machine page; its grain direction and stock quantity are preserved.',
            );
            return [
              {
                ...row,
                lengthMm: row.widthMm,
                widthMm: row.lengthMm,
                grainAxis: row.grainAxis === 'width' ? 'length' : 'width',
                stockRotationDeg: 90,
                originalLengthMm: row.lengthMm,
                originalWidthMm: row.widthMm,
                originalGrainAxis: row.grainAxis,
              },
            ];
          }
          warnings.push(
            'Stock ' +
              row.id +
              ' exceeds the 48 × 24 in job size in either orientation. Measure and add usable smaller blanks before nesting this row.',
          );
          return [];
        });
        const packed = await global.FabricationNesting.pack(parts, stock, {
          ...settings,
          maxTimeMs: settings.maxTrials === 8 ? 45000 : settings.maxTrials === 6 ? 30000 : 15000,
          isCancelled: () => cancelled || job !== generation,
          onProgress: (p) => {
            if (job !== generation) return;
            if (p.phase === 'packing') {
              $('fab-progress').value = p.trial;
              status(
                'Searching layout ' +
                  p.trial +
                  ' / ' +
                  p.maxTrials +
                  ' · ' +
                  p.placedParts +
                  ' / ' +
                  p.totalParts +
                  ' parts in this trial…',
              );
            }
          },
        });
        if (cancelled || job !== generation || packed.status === 'cancelled') throw new Error('Search cancelled.');
        if (packed.validation?.valid !== true || packed.status === 'invalid')
          throw new Error(
            'Layout validation failed: ' + (packed.validation?.issues || packed.warnings || []).join(' '),
          );
        for (const missing of packed.unplaced || []) {
          if (missing.reason === 'grain-fit' && Number.isFinite(missing.part.grainAngleDeg)) {
            const r = (-missing.part.grainAngleDeg * Math.PI) / 180,
              c = Math.cos(r),
              s = Math.sin(r),
              bounds = global.FabricationNesting.bounds(
                global.FabricationNesting.transformLoops(missing.part.nestingLoops, [c, s, -s, c, 0, 0]),
              );
            const margin =
              missing.part.materialKind === 'wood' || global.LogoModel.woods[missing.part.materialKey]
                ? settings.woodMarginMm
                : settings.metalMarginMm;
            missing.requiredStockAlongGrainMm = bounds.width + 2 * margin;
            missing.requiredStockAcrossGrainMm = bounds.height + 2 * margin;
            missing.message +=
              ' At this grain setting, allow at least ' +
              dim(missing.requiredStockAcrossGrainMm) +
              ' across the board grain and ' +
              dim(missing.requiredStockAlongGrainMm) +
              ' along it, including edge margins.';
          }
        }
        result = { ...packed, fabricationWarnings: [...new Set(warnings)] };
        if (result.boards.length) result.inventoryPlan = global.FabricationInventory.capture(getData(), result);
        files = global.FabricationExport.build(result, exportOptions());
        renderResult();
        return result;
      } catch (error) {
        if (job === generation) {
          result = null;
          files = null;
          status(error.message, error.message === 'Search cancelled.' ? '' : 'error');
        }
        return null;
      } finally {
        if (job === generation) {
          setBusy(false);
          $('fab-progress').hidden = true;
        }
      }
    }
    async function download() {
      if (busy || !result || !files) return null;
      const currentFiles = files,
        job = generation;
      try {
        $('fab-download').disabled = true;
        const blob = await global.FabricationExport.zip(currentFiles);
        if (job !== generation || files !== currentFiles) return null;
        options.onDownload(
          blob,
          'logo_lab64_batch' + (currentFiles.manifest.packageStatus === 'partial' ? '_partial' : '') + '.zip',
        );
        return blob;
      } catch (error) {
        if (job === generation && files === currentFiles) status(error.message, 'error');
        return null;
      } finally {
        $('fab-download').disabled = busy || !files;
      }
    }
    function open() {
      options.prepare?.();
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
      $('fab-design-name').value = options.getState().logo === 'motrpac' ? 'MoTrPAC study' : 'RP study';
    }
    function close() {
      cancelled = true;
      invalidatePlanner();
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
    function getData() {
      return copy({ format: 'logo-fabrication-workspace', version: 3, settings, inventory, batch, cutLedger });
    }
    function loadData(data) {
      if (!data) return; // Old model setups retain the current inventory and mixed batch.
      if (data.format !== 'logo-fabrication-workspace' || ![1, 2, 3].includes(data.version))
        throw new Error('Unrecognized fabrication workspace.');
      if (
        !Array.isArray(data.inventory) ||
        data.inventory.length > 1000 ||
        !Array.isArray(data.batch) ||
        data.batch.length > 30
      )
        throw new Error('Invalid fabrication inventory or batch.');
      const keys = new Set(materials.map((m) => m.key));
      const nextInventory = data.inventory.map((r, i) => {
        if (
          !keys.has(r.materialKey) ||
          ![r.thicknessMm, r.widthMm, r.lengthMm, r.quantity].every(Number.isFinite) ||
          r.thicknessMm <= 0 ||
          r.widthMm <= 0 ||
          r.lengthMm <= 0 ||
          r.quantity < 0 ||
          r.quantity > 10000 ||
          !Number.isInteger(r.quantity)
        )
          throw new Error('Invalid stock row in saved setup.');
        return {
          ...copy(r),
          id: typeof r.id === 'string' && r.id.length ? r.id : 'loaded-stock-' + i,
          materialKey: r.materialKey,
          thicknessMm: r.thicknessMm,
          widthMm: r.widthMm,
          lengthMm: r.lengthMm,
          quantity: r.quantity,
          grainAxis: r.grainAxis === 'width' ? 'width' : 'length',
          source: typeof r.source === 'string' ? r.source : 'Saved usable stock',
        };
      });
      if (new Set(nextInventory.map((r) => r.id)).size !== nextInventory.length)
        throw new Error('Saved stock rows must have unique identities.');
      const nextLedger = global.FabricationInventory.normalizeWorkspace({
        inventory: nextInventory,
        cutLedger: data.cutLedger,
      }).cutLedger;
      const nextBatch = data.batch.map((b, i) => {
        if (!b.state || !Number.isInteger(b.quantity) || b.quantity < 1 || b.quantity > 100)
          throw new Error('Invalid design quantity in saved setup.');
        const wm = b.wordmark || null;
        if (
          wm &&
          (!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(wm.dataUrl || '') ||
            wm.dataUrl.length > 2000000 ||
            ![wm.xMinMm, wm.zMinMm, wm.xMaxMm, wm.zMaxMm].every(Number.isFinite))
        )
          throw new Error('Invalid captured wordmark in saved setup.');
        return {
          id: 'design-' + (i + 1),
          name: cleanName(b.name, 'Design ' + (i + 1)),
          quantity: b.quantity,
          state: options.sanitizeState ? options.sanitizeState(b.state) : copy(b.state),
          shimSettings: copy(b.shimSettings || {}),
          wordmark: wm ? copy(wm) : null,
        };
      });
      const s = data.settings || {},
        hasLegacyGap = Number.isFinite(s.gapMm),
        hasLegacyMargin = Number.isFinite(s.marginMm),
        migrated =
          (hasLegacyGap && (!Number.isFinite(s.woodGapMm) || !Number.isFinite(s.metalGapMm))) ||
          (hasLegacyMargin && (!Number.isFinite(s.woodMarginMm) || !Number.isFinite(s.metalMarginMm)));
      settings = {
        ...defaults,
        preserveOffcuts: s.preserveOffcuts !== false,
        offcutMinLengthMm: number(s.offcutMinLengthMm, 50.8, 5, 1000),
        offcutMinWidthMm: number(s.offcutMinWidthMm, 25.4, 5, 1000),
        offcutTrimMm: number(s.offcutTrimMm, 3, 0, 50),
        grainAligned: s.grainAligned !== false,
        woodGapMm: number(
          s.woodGapMm,
          hasLegacyGap ? number(s.gapMm, defaults.woodGapMm, 0.1, 30) : defaults.woodGapMm,
          0.1,
          30,
        ),
        woodMarginMm: number(
          s.woodMarginMm,
          hasLegacyMargin ? number(s.marginMm, defaults.woodMarginMm, 0.1, 50) : defaults.woodMarginMm,
          0.1,
          50,
        ),
        metalGapMm: number(
          s.metalGapMm,
          hasLegacyGap ? number(s.gapMm, defaults.metalGapMm, 0.1, 30) : defaults.metalGapMm,
          0.1,
          30,
        ),
        metalMarginMm: number(
          s.metalMarginMm,
          hasLegacyMargin ? number(s.marginMm, defaults.metalMarginMm, 0.1, 50) : defaults.metalMarginMm,
          0.1,
          50,
        ),
        legacySpacingPreserved: migrated || s.legacySpacingPreserved === true,
        maxTrials: [3, 6, 8].includes(s.maxTrials) ? s.maxTrials : 6,
        includeMetal: s.includeMetal !== false,
        includeShims: !!s.includeShims,
        inventoryUnits: s.inventoryUnits === 'mm' ? 'mm' : 'in',
      };
      inventory = nextInventory;
      cutLedger = nextLedger;
      batch = nextBatch;
      serial = batch.length;
      invalidate('Saved batch and stock restored. Repack to regenerate the cutting files.');
      syncSettings();
      renderStock();
      renderBatch();
      setBusy(false);
    }
    // Workflow helpers share the fabrication panel's snapshots and inventory.
    const canonical = (v) =>
      Array.isArray(v)
        ? v.map(canonical)
        : v && typeof v === 'object'
          ? Object.fromEntries(
              Object.keys(v)
                .sort()
                .map((k) => [k, canonical(v[k])]),
            )
          : v;
    const stable = (v) => JSON.stringify(canonical(v));
    const viewOnlyKeys = new Set(['view', 'explode', 'showFront', 'showBack', 'showMetal', 'showBase', 'pocketTone']);
    const modelKey = (s) => stable(Object.fromEntries(Object.entries(s).filter(([key]) => !viewOnlyKeys.has(key))));
    const studyKey = () =>
      stable({
        model: modelKey(options.getState()),
        inventory,
        settings,
        analysis: options.getAnalysisSettings?.() || {},
      });
    function plannerStatus(message, tone = '') {
      const p = $('fab-plan-status');
      p.textContent = message;
      p.dataset.tone = tone;
    }
    function plannerBusyState(value) {
      plannerBusy = value;
      $('fab-plan-search').disabled = value || busy;
      $('fab-plan-cancel').hidden = !value;
      $('fab-pack').disabled = busy || value || !batch.length;
    }
    function invalidatePlanner(message) {
      plannerRun++;
      plannerResult = null;
      plannerSignature = null;
      plannerBusyState(false);
      $('fab-plan-results').replaceChildren();
      if (message) plannerStatus(message);
    }
    async function searchStockDesigns(overrides = {}) {
      if (busy || plannerBusy) return null;
      options.prepare?.();
      settingsFromInputs();
      const job = ++plannerRun;
      plannerResult = null;
      $('fab-plan-results').replaceChildren();
      plannerBusyState(true);
      plannerStatus('Checking the current design and your stock…');
      const baseline = studyKey();
      try {
        const quantity = Math.round(number($('fab-plan-copies').value, 1, 1, 25)),
          minTiltDeg = number($('fab-plan-tilt').value, 0, 0, 80);
        $('fab-plan-copies').value = String(quantity);
        $('fab-plan-tilt').value = minTiltDeg;
        const input = {
          ...overrides,
          state: copy(options.getState()),
          inventory: copy(inventory),
          quantity,
          packingSettings: copy(settings),
          minTiltDeg,
          allowGrainChange: $('fab-plan-grain').checked,
          allowBaseResize: $('fab-plan-base').checked,
          includeMetal: $('fab-plan-metal').checked,
          engravingMetrics: copy(options.getEngravingMetrics?.() || null),
          analysis: copy(options.getAnalysisSettings?.() || {}),
          maxTimeMs: overrides.maxTimeMs ?? 45000,
          maxProposals: 3,
          isCancelled: () => job !== plannerRun,
          onProgress: (p) => {
            if (job !== plannerRun) return;
            plannerStatus(
              p.phase === 'packing'
                ? 'Checking full layouts for a ' +
                    Number(p.widthMm).toFixed(1) +
                    ' mm logo' +
                    (Number.isFinite(p.placedParts) ? ' · ' + p.placedParts + ' / ' + p.totalParts + ' parts' : '') +
                    '…'
                : p.phase === 'geometry'
                  ? 'Checking model and joints for candidate ' + p.candidate + '…'
                  : 'Exploring dimensions and grain directions…',
            );
          },
        };
        const found = await global.StockDesigns.search(input);
        if (job !== plannerRun) return null;
        if (studyKey() !== baseline) {
          invalidatePlanner('Model or stock changed. Run the study again.');
          return null;
        }
        plannerResult = found;
        plannerSignature = baseline;
        renderProposals();
        return found;
      } catch (error) {
        if (job === plannerRun) plannerStatus(error.message, 'error');
        return null;
      } finally {
        if (job === plannerRun) plannerBusyState(false);
      }
    }
    function renderProposals() {
      const box = $('fab-plan-results');
      box.replaceChildren();
      if (!plannerResult) return;
      const list = plannerResult.proposals || [];
      if (!list.length) {
        const rejection = plannerResult.diagnostics?.rejections?.[0]?.reason;
        plannerStatus(
          (plannerResult.status === 'time-budget'
            ? 'The time limit ended without a complete candidate.'
            : 'No complete candidate was found within these constraints.') +
            (rejection ? ' ' + rejection : '') +
            ' Try a different grain option, fewer copies, a lower angle target, or more suitable stock.',
          'warning',
        );
        return;
      }
      plannerStatus(
        list.length +
          ' feasible alternative' +
          (list.length === 1 ? '' : 's') +
          ' found. ' +
          plannerResult.scopeNote +
          ' Apply a candidate and pack the batch to optimize its final reusable offcuts.' +
          (plannerResult.status === 'time-budget' ? ' Search time limit reached.' : ''),
        'success',
      );
      for (const proposal of list) {
        const card = element('article', 'fab-proposal');
        card.appendChild(
          element(
            'h4',
            null,
            Number(proposal.state.width).toFixed(1) +
              ' mm logo · ' +
              (proposal.scale * 100).toFixed(1) +
              '% of current width',
          ),
        );
        const stats = element('dl');
        for (const [label, value] of [
          ['Base', dim(proposal.state.baseWidth) + ' × ' + dim(proposal.state.baseDepth)],
          ['Assembled grain', Number(proposal.state.grain).toFixed(1) + '°'],
          ['Ideal tipping angle', Number(proposal.idealTiltDeg).toFixed(1) + '°'],
          ['Estimated mass', Number(proposal.massG).toFixed(0) + ' g'],
          ['Selected parts', proposal.layout.stats.placedParts + '/' + proposal.layout.stats.requestedParts],
          ['Boards / sheets', proposal.layout.boards.length],
        ]) {
          const item = element('div');
          item.append(element('dt', null, label), element('dd', null, String(value)));
          stats.appendChild(item);
        }
        card.appendChild(stats);
        card.appendChild(
          element(
            'p',
            'fab-help',
            proposal.scope === 'wood-only'
              ? 'Complete wood layout. Metal insert and purchased hardware are still needed.'
              : 'Complete wood and metal layout. Purchased hardware is separate.',
          ),
        );
        const details = element('details'),
          summary = element('summary', null, 'Review ' + proposal.changes.length + ' dimension / grain changes'),
          ul = element('ul');
        for (const c of proposal.changes)
          ul.appendChild(
            element(
              'li',
              null,
              c.label + ': ' + Number(c.before).toFixed(3) + ' → ' + Number(c.after).toFixed(3) + ' ' + (c.unit || ''),
            ),
          );
        details.append(summary, ul);
        card.appendChild(details);
        if (proposal.warnings?.length) {
          const note = element('details'),
            list = element('ul');
          note.appendChild(element('summary', null, 'Model and fabrication notes'));
          for (const w of proposal.warnings) list.appendChild(element('li', null, w));
          note.appendChild(list);
          card.appendChild(note);
        }
        const button = element('button', 'btn', 'Apply to current model');
        button.type = 'button';
        button.addEventListener('click', () => applyStockProposal(proposal.id));
        card.appendChild(button);
        box.appendChild(card);
      }
    }
    function applyStockProposal(id) {
      const proposal = plannerResult?.proposals?.find((p) => p.id === id);
      if (!proposal) return null;
      if (studyKey() !== plannerSignature) {
        invalidatePlanner('Model, stock or settings changed. Run the study again.');
        return null;
      }
      const before = copy(options.getState());
      let applied = false;
      try {
        if (typeof options.onApplyDesign !== 'function') throw new Error('Design application is unavailable.');
        options.onApplyDesign(copy(proposal.state));
        applied = true;
        options.prepare?.();
        const actual = options.getState();
        for (const c of proposal.changes)
          if (typeof actual[c.key] === 'number' && Math.abs(actual[c.key] - proposal.state[c.key]) > 1e-6)
            throw new Error(
              'The current controls adjusted ' + c.label + '. The candidate was not applied; run the study again.',
            );
        options.captureWordmark?.();
        appliedUndo = before;
        appliedSignature = modelKey(actual);
        $('fab-plan-undo').hidden = false;
        invalidatePlanner(
          'Candidate applied to the current model. Review it with Back to model, then Add current design to capture its new artwork. Your existing batch snapshots are unchanged.',
        );
        return copy(actual);
      } catch (error) {
        if (applied) options.onApplyDesign(before);
        plannerStatus(error.message, 'error');
        return null;
      }
    }
    function undoAppliedDesign() {
      if (!appliedUndo) return null;
      if (modelKey(options.getState()) !== appliedSignature) {
        plannerStatus(
          'The model has changed since that candidate was applied. Undo would overwrite those edits.',
          'warning',
        );
        return null;
      }
      const restored = copy(appliedUndo);
      options.onApplyDesign(restored);
      appliedUndo = null;
      appliedSignature = null;
      $('fab-plan-undo').hidden = true;
      invalidatePlanner('The earlier model is restored.');
      return restored;
    }
    function renderReadiness() {
      const host = $('fab-readiness');
      host.replaceChildren();
      host.hidden = !result;
      if (!result) return;
      const add = (text, state) => {
        const p = element('p', null, text);
        p.dataset.state = state;
        host.appendChild(p);
      };
      add('Checked: contour spacing, stock edges, grain constraints, material match and part accounting.', 'checked');
      add(
        result.unplaced.length
          ? 'Stock needed: ' +
              result.unplaced.length +
              ' selected part' +
              (result.unplaced.length === 1 ? '' : 's') +
              ' remain unplaced.'
          : 'Every selected part has a stock placement.',
        result.unplaced.length ? 'missing' : 'checked',
      );
      if (!settings.includeMetal)
        add('Metal is excluded from this layout. Each sculpture still needs its insert.', 'pending');
      const manual = files?.manifest?.manualOperations?.length || 0;
      if (manual) add(manual + ' manual operation records are included in the guides.', 'pending');
      add('Workshop checks remain: measured fit, kerf, pocket depth and any registered board flip.', 'pending');
    }
    function renderHistory() {
      if (!$('fab-stock-undo')) return;
      const records = (cutLedger?.entries || []).filter((e) => e.status === 'recorded'),
        undo = global.FabricationInventory.previewUndo({ inventory, cutLedger });
      $('fab-stock-undo').disabled = !undo.valid;
      $('fab-stock-undo').title = undo.valid
        ? 'Restore stock quantities and remove the last recorded remnants'
        : undo.errors.join(' ');
      $('fab-stock-history').textContent = records.length
        ? records.length +
          ' stock update' +
          (records.length === 1 ? '' : 's') +
          ' recorded · ' +
          records.reduce((n, e) => n + e.addedStock.length, 0) +
          ' measured offcuts added. Save setup to keep your inventory and history.'
        : 'No active cut records. Packing and downloading leave stock unchanged.';
    }
    let cutInputs = [];
    function renderCutPanel() {
      const host = $('fab-cut-boards');
      host.replaceChildren();
      cutInputs = [];
      $('fab-cut-panel').hidden = !result?.boards?.length;
      $('fab-record-cuts').disabled = true;
      if (!result?.boards?.length) return;
      const review = global.FabricationInventory.previewCommit(getData(), result, { boardIds: [] });
      if (!review.valid) {
        $('fab-cut-status').textContent = review.errors.join(' ');
        $('fab-cut-summary').textContent = 'Repack after stock or layout edits before recording this job.';
        return;
      }
      for (const b of review.boards) {
        const card = element('div', 'fab-cut-board');
        card.dataset.completed = String(b.completed);
        const label = element('label', 'fab-check'),
          selected = element('input');
        selected.type = 'checkbox';
        selected.dataset.boardId = b.boardId;
        selected.disabled = !b.eligible;
        label.append(
          selected,
          element(
            'span',
            null,
            materialName(b.materialKey) +
              ' · board ' +
              b.stockOrdinal +
              ' · ' +
              b.parts +
              ' parts' +
              (b.completed ? ' · recorded' : ''),
          ),
        );
        card.appendChild(label);
        const record = { boardId: b.boardId, selected, remnants: [] };
        if (b.eligible)
          for (const r of b.remnants) {
            const wrap = element('div', 'fab-cut-remnant'),
              choice = element('label', 'fab-check'),
              keep = element('input');
            keep.type = 'checkbox';
            keep.disabled = true;
            keep.dataset.remnantId = r.id;
            choice.append(
              keep,
              element('span', null, 'Save measured offcut · estimate ' + dim(r.lengthMm) + ' × ' + dim(r.widthMm)),
            );
            wrap.appendChild(choice);
            const fields = element('div', 'fab-cut-dimensions'),
              values = {};
            for (const [key, title] of [
              ['lengthMm', 'Length · mm'],
              ['widthMm', 'Width · mm'],
              ['thicknessMm', 'Thickness · mm'],
            ]) {
              const l = element('label', null, title),
                i = element('input');
              i.type = 'number';
              i.min = '0';
              i.step = 'any';
              i.value = '';
              i.disabled = true;
              i.dataset.measure = key;
              if (key !== 'thicknessMm') i.max = String(r[key]);
              l.appendChild(i);
              fields.appendChild(l);
              values[key] = i;
              i.addEventListener('input', updateCutSummary);
            }
            wrap.appendChild(fields);
            card.appendChild(wrap);
            record.remnants.push({ id: r.id, keep, values, estimate: r });
            keep.addEventListener('change', () => {
              for (const input of Object.values(values)) input.disabled = !keep.checked;
              updateCutSummary();
            });
          }
        selected.addEventListener('change', () => {
          for (const r of record.remnants) {
            r.keep.disabled = !selected.checked;
            for (const i of Object.values(r.values)) i.disabled = !selected.checked || !r.keep.checked;
          }
          updateCutSummary();
        });
        cutInputs.push(record);
        host.appendChild(card);
      }
      updateCutSummary();
    }
    function readCutSelection() {
      const boardIds = [],
        remnants = [];
      let valid = true;
      for (const b of cutInputs) {
        if (!b.selected.checked || b.selected.disabled) continue;
        boardIds.push(b.boardId);
        for (const r of b.remnants) {
          if (!r.keep.checked) continue;
          const measured = { boardId: b.boardId, remnantId: r.id, measured: true };
          for (const [key, input] of Object.entries(r.values)) {
            const v = input.value.trim() ? Number(input.value) : NaN;
            if (!Number.isFinite(v) || v <= 0 || (key !== 'thicknessMm' && v > r.estimate[key] + 1e-6)) valid = false;
            measured[key] = v;
          }
          remnants.push(measured);
        }
      }
      return { boardIds, remnants, valid };
    }
    function updateCutSummary() {
      const s = readCutSelection();
      $('fab-record-cuts').disabled = !s.boardIds.length || !s.valid;
      $('fab-cut-summary').textContent = s.boardIds.length
        ? 'This will subtract ' +
          s.boardIds.length +
          ' completed board' +
          (s.boardIds.length === 1 ? '' : 's') +
          ' and add ' +
          s.remnants.length +
          ' measured offcut' +
          (s.remnants.length === 1 ? '' : 's') +
          '.' +
          (!s.valid ? ' Enter all usable measurements within the proposed rectangle.' : '')
        : 'Select the boards you have finished cutting.';
    }
    function recordCuts(selection) {
      if (!result) return null;
      const request = selection || readCutSelection();
      try {
        const done = global.FabricationInventory.commit(getData(), result, request);
        inventory = done.workspace.inventory;
        cutLedger = done.workspace.cutLedger;
        invalidatePlanner();
        renderStock();
        renderCutPanel();
        $('fab-cut-status').dataset.tone = 'success';
        $('fab-cut-status').textContent =
          'Recorded ' +
          done.transaction.boards.length +
          ' completed board(s) and ' +
          done.transaction.addedStock.length +
          ' measured offcut(s). Existing exports still describe the original job; repacking starts a new job using remaining stock.' +
          (done.warnings.length ? ' ' + done.warnings.join(' ') : '');
        return done;
      } catch (error) {
        $('fab-cut-status').textContent = error.message;
        $('fab-cut-status').dataset.tone = 'error';
        return null;
      }
    }
    function undoStockUpdate() {
      try {
        const done = global.FabricationInventory.undo(getData());
        inventory = done.workspace.inventory;
        cutLedger = done.workspace.cutLedger;
        invalidatePlanner();
        renderStock();
        if (result) renderCutPanel();
        status('The last stock update was undone. Inventory quantities and measured offcuts are restored.');
        return done;
      } catch (error) {
        status(error.message, 'error');
        return null;
      }
    }

    for (const id of [
      'fab-offcuts',
      'fab-offcut-length',
      'fab-offcut-width',
      'fab-offcut-trim',
      'fab-grain',
      'fab-gap',
      'fab-margin',
      'fab-metal-gap',
      'fab-metal-margin',
      'fab-effort',
      'fab-metal',
      'fab-shims',
    ])
      $(id).addEventListener('change', () => {
        const previous = spacingControls
          .filter(([, key]) => !key.startsWith('offcut'))
          .map(([, key]) => settings[key])
          .join(',');
        settingsFromInputs();
        if (
          previous !==
          spacingControls
            .filter(([, key]) => !key.startsWith('offcut'))
            .map(([, key]) => settings[key])
            .join(',')
        ) {
          settings.legacySpacingPreserved = false;
          renderSpacingNotice();
        }
        invalidate();
      });
    $('fab-spacing-defaults').addEventListener('click', () => {
      for (const [, key] of spacingControls.filter(([, key]) => !key.startsWith('offcut')))
        settings[key] = defaults[key];
      settings.legacySpacingPreserved = false;
      syncSettings();
      invalidate('Roomier defaults applied: wood 6 mm / 10 mm, metal 3 mm / 5 mm. Repack to use them.');
    });
    $('fab-save-setup').hidden = typeof options.onSaveSetup !== 'function';
    $('fab-save-setup').addEventListener('click', async () => {
      try {
        if (typeof options.onSaveSetup !== 'function') return;
        await options.onSaveSetup();
        status('Setup saved with the current batch, stock and packing settings.');
      } catch (error) {
        status(error.message, 'error');
      }
    });
    for (const button of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-fab-units]')))
      button.addEventListener('click', () => {
        settings.inventoryUnits = button.dataset.fabUnits;
        syncSettings();
        renderStock();
        renderBatch();
        if (result) renderBoard();
      });
    $('fab-stock-add').addEventListener('click', () => {
      inventory.push({
        id: 'manual-stock-' + Date.now() + '-' + ++serial,
        materialKey: 'walnut',
        thicknessMm: 6.35,
        widthMm: 101.6,
        lengthMm: 609.6,
        quantity: 1,
        grainAxis: 'length',
        source: 'User-measured stock',
      });
      invalidate();
      renderStock();
    });
    $('fab-stock-reset').addEventListener('click', () => {
      inventory = copy(global.FabricationStock.inventory);
      cutLedger = { version: 1, nextSequence: 1, entries: [] };
      invalidate('The original 48-board order is restored. Repack to use it.');
      renderStock();
    });
    $('fab-add-design').addEventListener('click', addCurrent);
    $('fab-pack').addEventListener('click', pack);
    $('fab-download').addEventListener('click', download);
    $('fab-close').addEventListener('click', close);
    $('fab-cancel').addEventListener('click', () => {
      cancelled = true;
      status('Cancelling search…');
    });
    dialog.addEventListener('cancel', () => {
      cancelled = true;
      invalidatePlanner();
    });
    $('fab-board-select').addEventListener('change', renderBoard);
    $('fab-plan-search').addEventListener('click', () => searchStockDesigns());
    $('fab-plan-cancel').addEventListener('click', () =>
      invalidatePlanner('Study cancelled. The current design is unchanged.'),
    );
    $('fab-plan-undo').addEventListener('click', undoAppliedDesign);
    for (const id of ['fab-plan-copies', 'fab-plan-tilt', 'fab-plan-grain', 'fab-plan-base', 'fab-plan-metal'])
      $(id).addEventListener('change', () => invalidatePlanner('Study options changed. Run the search again.'));
    $('fab-record-cuts').addEventListener('click', () => recordCuts());
    $('fab-stock-undo').addEventListener('click', undoStockUpdate);
    syncSettings();
    renderStock();
    renderBatch();
    return {
      open,
      close,
      addCurrent,
      pack,
      download,
      getData,
      loadData,
      searchStockDesigns,
      applyStockProposal,
      undoAppliedDesign,
      recordCuts,
      undoStockUpdate,
      getResult: () => result,
      getFiles: () => files,
      getProposals: () => plannerResult,
      version: '3.0.0',
    };
  }
  global.FabricationPanel = { create, defaults, version: '1.0.0' };
})(typeof window === 'undefined' ? globalThis : window);
