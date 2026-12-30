import { byId as $ } from './controls.js';
import { initialState, submit } from './api.js';
import './viewer.js';
import './stock.js';
import './panels.js';
import './core/optimization.js';
import './optimization-panel.js';

(function () {
  'use strict';
  const {
    MaterialDensities,
    OptimizerPanel,
    BaseHardware,
    Solid2D,
    BaseShims,
    AssembledAnalysis,
    MotrpacConcept,
    WarningFixes,
    DirectEditor,
    RP3D,
    FabricationPanel,
    ShimPanel,
    InspectionLayout,
    KerfCalibration,
    BalancePanel,
    LogoModel,
    DisplayModes,
  } = /** @type {Record<string, any>} */ (globalThis);
  const all = (sel) => Array.from(document.querySelectorAll(sel));
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const entryKeys = ['leftEntry', 'smallUpperEntry', 'smallLowerEntry'];
  const angleKeys = ['leftConnectorStyle', 'smallUpperConnectorStyle', 'smallLowerConnectorStyle'];
  const coreParts = ['left', 'main', 'small'],
    coreFields = coreParts.flatMap((part) => ['Length', 'Width', 'Angle'].map((field) => part + 'Core' + field));
  const coreNames = { left: 'Left ribbon', main: 'Main ribbon', small: 'Small ribbon' };
  const webFields = coreParts.flatMap((part) => ['Length', 'Width'].map((field) => part + 'Web' + field));
  const hardwareFields = [
    'screwDiameter',
    'screwClearance',
    'screwHeadDiameter',
    'screwHeadAngle',
    'screwLength',
    'insertOuterDiameter',
    'insertBoreDiameter',
    'insertLength',
    'screwPairs',
    'hardwareEndInset',
    'hardwareSideInset',
  ];
  const isInspection = (view) => view === 'pockets' || view === 'layout';
  const bootSetup = globalThis.WorkshopDefaults || {};
  const angleEntries = {
    leftConnectorStyle: 'leftEntry',
    smallUpperConnectorStyle: 'smallUpperEntry',
    smallLowerConnectorStyle: 'smallLowerEntry',
  };
  function entryActive(s, key) {
    return (
      s.logo === 'rp' &&
      (key === 'leftEntry'
        ? s.leftBridge !== 'upper'
        : key === 'smallUpperEntry'
          ? s.bridge !== 'lower'
          : s.bridge !== 'upper')
    );
  }
  // Comfortable slider spans, not limits on exact numeric entry.
  const spans = {
    width: [30, 250],
    stem: [0, 120],
    wood: [0.7, 25],
    backWood: [0.7, 25],
    baseWood: [0.7, 30],
    upperWood: [0.7, 30],
    metal: [0.1, 15],
    web: [0.3, 15],
    postWidth: [0.3, 20],
    railHeight: [0.3, 30],
    railInset: [0.6, 120],
    clearance: [0, 1],
    depthAllowance: [0, 2],
    baseWidth: [30, 300],
    baseDepth: [10, 160],
    hexSize: [0.1, 40],
    keyWidth: [1, 35],
    edgeWarn: [0, 8],
    explode: [0, 100],
    grain: [-180, 180],
    textHeight: [0.1, 12],
    textInset: [0, 40],
    leftEntry: [0, 100],
    smallUpperEntry: [0, 100],
    smallLowerEntry: [0, 100],
  };
  const natural = {
    width: { min: 10 },
    stem: { min: 0 },
    wood: { min: 0.7 },
    backWood: { min: 0.7 },
    baseWood: { min: 0.7 },
    upperWood: { min: 0.7 },
    metal: { min: 0.1 },
    web: { min: 0.3 },
    postWidth: { min: 0.3 },
    railHeight: { min: 0.3 },
    railInset: { min: 0.6 },
    clearance: { min: 0 },
    depthAllowance: { min: 0 },
    baseWidth: { min: 2 },
    baseDepth: { min: 2 },
    hexSize: { min: 0.1 },
    keyWidth: { min: 0.1 },
    edgeWarn: { min: 0 },
    explode: { min: 0, max: 100 },
    grain: { min: -180, max: 180 },
    textHeight: { min: 0.1 },
    textInset: { min: 0 },
    leftEntry: { min: 0, max: 100 },
    smallUpperEntry: { min: 0, max: 100 },
    smallLowerEntry: { min: 0, max: 100 },
  };
  for (const part of coreParts) {
    spans[part + 'CoreLength'] = [1, 200];
    natural[part + 'CoreLength'] = { min: 0.1 };
    spans[part + 'CoreWidth'] = [1, 35];
    natural[part + 'CoreWidth'] = { min: 0.1 };
    spans[part + 'CoreAngle'] = [15, 85];
    natural[part + 'CoreAngle'] = { min: 15, max: 85 };
  }
  for (const part of coreParts) {
    spans[part + 'WebLength'] = [1, 240];
    natural[part + 'WebLength'] = { min: 0.1 };
    spans[part + 'WebWidth'] = [0.3, 16];
    natural[part + 'WebWidth'] = { min: 0.3 };
  }
  for (const key of hardwareFields) {
    spans[key] =
      key === 'screwHeadAngle'
        ? [60, 120]
        : key === 'screwLength'
          ? [4, 40]
          : key === 'screwPairs'
            ? [1, 6]
            : key === 'hardwareEndInset' || key === 'hardwareSideInset'
              ? [4, 40]
              : [1, 12];
    natural[key] = key === 'screwHeadAngle' ? { min: 60, max: 120 } : key === 'screwPairs' ? { min: 1 } : { min: 0.1 };
  }
  const enums = {
    logo: ['rp', 'motrpac'],
    connectorStyle: ['perpendicular', 'segment'],
    leftConnectorStyle: ['perpendicular', 'segment'],
    smallUpperConnectorStyle: ['perpendicular', 'segment'],
    smallLowerConnectorStyle: ['perpendicular', 'segment'],
    bridge: ['upper', 'lower', 'both'],
    leftBridge: ['upper', 'lower', 'both'],
    support: ['twin', 'left', 'right'],
    baseJoint: ['end', 'split', 'slots'],
    baseShape: ['rounded', 'chamfered', 'oval'],
    woodType: Object.keys(LogoModel.woods),
    baseType: Object.keys(LogoModel.woods),
    metalType: ['steel', 'aluminum', 'dark'],
    pocketTone: ['brown', 'charcoal', 'black'],
    view: ['assembled', 'stability', 'exploded', 'pockets', 'layout', 'metal'],
    textLayout: ['single', 'stacked'],
    textCorner: ['right', 'left', 'center'],
  };
  let state = { ...initialState(), view: 'assembled' },
    saved = clone(bootSetup.savedModels || { rp: null, motrpac: null }),
    viewer = null,
    scene = null,
    timer = 0,
    first = true,
    toastTimer = 0;
  let appearance = {
    lighting: 'daylight',
    exposure: 1.05,
    ground: true,
    spin: false,
    units: 'mm',
    corePart: 'left',
    translucency: 0,
    showStability: false,
    showShims: true,
    shimThicknessMm: 0.05,
    shimEnabled: true,
    pushPercent: 100,
    pushAngle: 0,
    frictionEnabled: false,
    frictionCoefficient: 0.4,
    densityOverrides: {},
    motrpacDisplay: 'flat',
    referenceForceN: 1,
    reserveTarget: 2,
    reserveScope: 'weakest',
    optimizer: OptimizerPanel?.defaults || {},
    ...clone(bootSetup.appearance || {}),
    showBalance: false,
  };
  let spatialCamera = bootSetup.camera ? clone(bootSetup.camera) : null;
  let engravingMetrics = null;
  let focusView = false,
    directEditor = null,
    directEnabled = true,
    lastDirectStatus = null,
    balancePanel = null,
    optimizerPanel = null,
    analysisPanel = null,
    shimPanel = null,
    fabricationPanel = null;
  let warningFixCache = null,
    lastWarningFix = null,
    warningFixRecords = [];
  if (OptimizerPanel) appearance.optimizer = OptimizerPanel.normalizeSettings(appearance.optimizer);
  const paletteButtons = [];
  let partWoodRows = [],
    partWoodSignature = '';
  // Original preview fills in the recovered scaled_outer_profiles.json, A–E.
  const motrpacColorRefs = ['#b40e2c', '#46257e', '#62a746', '#3a9fd1', '#cb9f1c'];
  const motrpacWoodPreset = ['padauk', 'purpleheart', 'limba', 'maple', 'yellowheart'];
  // Descriptions of the illustrative preview materials, shown only for selections.
  const woodAppearance = {
    walnut: 'Warm brown · pronounced grain',
    beech: 'Pale honey · subtle grain',
    limba: 'Golden cream · flowing grain',
    alder: 'Warm amber · subtle grain',
    basswood: 'Light cream · soft grain',
    purpleheart: 'Deep purple · subtle grain',
    yellowheart: 'Golden yellow · fine grain',
    padauk: 'Red-orange · flowing grain',
    rosewood: 'Dark brown · strong streaks',
    maple: 'Pale cream · subtle grain',
  };
  function linked(s) {
    if (s.matchFaces) s.backWood = s.wood;
    if (s.matchBase) s.upperWood = s.baseWood;
    if (s.matchPost) s.postWidth = s.web;
    if (s.matchHardwareInsets) s.hardwareSideInset = s.hardwareEndInset;
    if (s.logo === 'motrpac') {
      const k = s.width / MotrpacConcept.source.width;
      s.web = MotrpacConcept.source.web * k;
      s.hexSize = MotrpacConcept.source.hexSize * k;
      s.clearance = MotrpacConcept.source.clearance * k;
      if (s.matchPost) s.postWidth = s.web;
    }
    return s;
  }
  function limits(s) {
    const physical = { ...(LogoModel.controlLimits ? LogoModel.controlLimits(s) : {}) },
      hardware = s.logo === 'rp' && BaseHardware?.controlLimits ? BaseHardware.controlLimits(s) : {};
    for (const [key, bound] of Object.entries(hardware)) {
      const prior = physical[key] || {};
      physical[key] = {
        min: Math.max(prior.min ?? -Infinity, bound.min ?? -Infinity),
        max: Math.min(prior.max ?? Infinity, bound.max ?? Infinity),
      };
    }
    const out = {};
    for (const key of Object.keys(spans))
      out[key] = {
        min: Math.max(natural[key]?.min ?? -Infinity, physical[key]?.min ?? -Infinity),
        max: Math.min(natural[key]?.max ?? Infinity, physical[key]?.max ?? Infinity),
      };
    return out;
  }
  function clampValue(value, limit) {
    return Math.max(limit.min, Math.min(limit.max, value));
  }
  function numericInput(el) {
    const raw = String(el.value).trim();
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  }
  function effectiveAppearance() {
    const flatM = state.logo === 'motrpac';
    return {
      ...appearance,
      ground:
        appearance.ground &&
        !isInspection(state.view) &&
        (!flatM || (appearance.motrpacDisplay === 'flat' && state.view === 'assembled' && !state.explode)),
    };
  }
  function setPresentationCamera(preset = 'perspective') {
    if (!viewer) return;
    viewer.setCameraPreset(preset);
    if (
      preset === 'perspective' &&
      state.logo === 'motrpac' &&
      appearance.motrpacDisplay === 'flat' &&
      state.view === 'assembled'
    )
      viewer.setState({ pitch: 0.92, yaw: -0.25 });
  }
  function syncGroundControl() {
    const inspect =
        isInspection(state.view) ||
        (state.logo === 'motrpac' &&
          (appearance.motrpacDisplay === 'wall' || state.view !== 'assembled' || state.explode > 0)),
      control = $('ground');
    if (control) {
      control.checked = appearance.ground;
      control.disabled = inspect;
      control.title = inspect
        ? 'Ground is hidden for inspection and wall-mounted displays.'
        : 'Show the ground and contact shadow in assembly views.';
    }
    if ($('ground-note')) $('ground-note').hidden = !inspect;
  }
  function sanitize(raw, edited) {
    raw = { ...raw, ...(BaseHardware?.normalizePattern ? BaseHardware.normalizePattern(raw) : {}) };
    const width = Number.isFinite(Number(raw.width)) ? Number(raw.width) : LogoModel.defaults.width,
      coreDefaults = LogoModel.coreDefaults?.(width) || {};
    for (const key of coreFields)
      if (!Number.isFinite(Number(raw[key])))
        raw[key] =
          key.endsWith('Width') && Number.isFinite(Number(raw.keyWidth))
            ? Number(raw.keyWidth)
            : (coreDefaults[key] ?? LogoModel.defaults[key]);
    for (const key of angleKeys)
      if (!enums[key].includes(raw[key]))
        raw[key] = enums.connectorStyle.includes(raw.connectorStyle) ? raw.connectorStyle : LogoModel.defaults[key];
    const next = { ...LogoModel.defaults, ...(BaseHardware?.defaults || {}) };
    const webDefaults =
      LogoModel.webDefaults?.(width, Number.isFinite(Number(raw.web)) ? Number(raw.web) : LogoModel.defaults.web) || {};
    for (const key of webFields) if (!Number.isFinite(Number(raw[key]))) raw[key] = webDefaults[key] ?? next[key];
    for (const key of Object.keys(next)) {
      if (!(key in raw)) continue;
      if (key === 'partWoods') next[key] = LogoModel.sanitizePartWoods(raw[key]);
      else if (spans[key]) {
        const n = key === 'screwPairs' ? Math.round(Number(raw[key])) : Number(raw[key]);
        if (Number.isFinite(n))
          next[key] = clampValue(n, { min: natural[key]?.min ?? -Infinity, max: natural[key]?.max ?? Infinity });
      } else if (enums[key]) {
        if (enums[key].includes(raw[key])) next[key] = raw[key];
      } else if (typeof next[key] === 'boolean') next[key] = raw[key] === true;
      else if (key === 'concept') next[key] = Object.hasOwn(LogoModel.presets, raw[key]) ? raw[key] : 'custom';
    }
    // Older setups split the upper slab front/back. Both current entry layouts
    // use a single upper slab; twin posts need rear access for assembly.
    if (next.logo === 'motrpac' && next.view === 'stability') next.view = 'assembled';
    if (next.view === 'stability') {
      next.explode = 0;
      next.showFront = true;
      next.showBack = true;
      next.showBase = true;
      next.showMetal = true;
    }
    if (next.baseJoint === 'split') next.baseJoint = next.support === 'twin' ? 'slots' : 'end';
    if (next.baseJoint === 'end' && next.support === 'twin') {
      if (edited === 'baseJoint') next.support = 'left';
      else next.baseJoint = 'slots';
    }
    linked(next);
    // The field being moved reaches its physical stop before dependent controls update.
    // Changing a connection may need more logo width. Expand its supporting
    // base first so a narrow old base does not silently thin the metal web.
    const preferred = ['connectorStyle', ...angleKeys, 'bridge', 'leftBridge'].includes(edited)
      ? ['width', 'baseWidth']
      : [];
    const keys = [...preferred, ...Object.keys(spans).filter((k) => k !== edited && !preferred.includes(k))];
    if (edited && spans[edited]) keys.unshift(edited);
    for (let pass = 0; pass < 8; pass++) {
      let changed = false;
      for (const key of keys) {
        if (
          next.logo === 'motrpac' &&
          (['web', 'hexSize', 'clearance', 'keyWidth'].includes(key) || [...coreFields, ...webFields].includes(key))
        )
          continue;
        if (entryKeys.includes(key) && !entryActive(next, key)) continue;
        if (
          (key === 'backWood' && next.matchFaces) ||
          (key === 'upperWood' && next.matchBase) ||
          (key === 'postWidth' && next.matchPost) ||
          (key === 'hardwareSideInset' && next.matchHardwareInsets)
        )
          continue;
        const bound = limits(next)[key];
        if (bound.max < bound.min) continue;
        const v = key === 'screwPairs' ? Math.round(clampValue(next[key], bound)) : clampValue(next[key], bound);
        if (Math.abs(next[key] - v) > 1e-9) {
          next[key] = v;
          changed = true;
          linked(next);
        }
      }
      if (!changed) break;
    }
    return linked(next);
  }
  function fmt(n, d = 2) {
    const str = Number(n).toFixed(d);
    return d ? str.replace(/\.?0+$/, '') : str;
  }
  function lengthKey(key) {
    return !!spans[key] && !['explode', 'grain', 'screwPairs', ...entryKeys].includes(key) && !key.endsWith('Angle');
  }
  function displayScale(key) {
    return lengthKey(key) && appearance.units === 'in' ? 1 / 25.4 : 1;
  }
  function formatDimension(mm, d = 2) {
    const metric = fmt(mm, d) + ' mm',
      imperial = fmt(mm / 25.4, Math.max(3, d)) + ' in';
    return appearance.units === 'in' ? imperial : appearance.units === 'both' ? metric + ' / ' + imperial : metric;
  }
  function formatSize(values, d = 2) {
    const metric = values.map((v) => fmt(v, d)).join(' × ') + ' mm',
      imperial = values.map((v) => fmt(v / 25.4, Math.max(3, d))).join(' × ') + ' in';
    return appearance.units === 'in' ? imperial : appearance.units === 'both' ? metric + ' / ' + imperial : metric;
  }
  function formatEditValue(value, unit, key) {
    return unit === '%' ? fmt(value, 1) + '%' : unit === '°' ? fmt(value, 1) + '°' : formatDimension(value, 3);
  }
  function updateEngravingReadout() {
    const el = $('engraving-size');
    if (!el) return;
    if (!engravingMetrics) {
      el.textContent = '';
      return;
    }
    const { capital, w, h, factor } = engravingMetrics;
    el.textContent =
      formatDimension(capital, 2) +
      ' capitals · ' +
      formatSize([w, h], 1) +
      ' footprint' +
      (factor < 0.999 ? ' (reduced to fit)' : '') +
      '. Preview lettering; engraving depth is not simulated.';
  }
  function setUnits(mode) {
    if (!['mm', 'in', 'both'].includes(mode)) return;
    appearance.units = mode;
    sync(false);
    if (scene) updateReadout();
    updateEngravingReadout();
    if (balancePanel) balancePanel.refresh();
    if (analysisPanel) analysisPanel.refresh();
    if (shimPanel) shimPanel.refresh();
    if (optimizerPanel) optimizerPanel.refresh();
    if (directEditor) directEditor.refresh();
    if (lastDirectStatus) directStatus(lastDirectStatus);
  }
  function selectCore(part) {
    if (!coreParts.includes(part)) return;
    appearance.corePart = part;
    sync(false);
    if (scene) updateReadout();
  }
  function notify(msg) {
    $('toast').textContent = msg;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => ($('toast').hidden = true), 3500);
  }
  function directStatus(data) {
    if (
      ['core', 'web'].includes(data.selection?.kind) &&
      coreParts.includes(data.selection.part) &&
      appearance.corePart !== data.selection.part
    )
      selectCore(data.selection.part);
    const enabled = !!data.enabled;
    $('scene').setAttribute(
      'aria-label',
      enabled
        ? 'Interactive sculpture editor. Hover over a drag target to reveal its handle; select parts for size controls. Drag background to rotate; Escape cancels a drag.'
        : 'Interactive three-dimensional sculpture. Drag to rotate; Shift-drag to pan; scroll or pinch to zoom.',
    );
    $('mode-edit').setAttribute('aria-pressed', String(enabled));
    $('mode-rotate').setAttribute('aria-pressed', String(!enabled));
    $('edit-undo').disabled = !data.canUndo;
    $('edit-redo').disabled = !data.canRedo;
    $('edit-selection').textContent = enabled ? data.label || 'Edit the sculpture' : 'Rotate the view';
    $('edit-hint').textContent =
      data.hint ||
      (enabled
        ? 'Drag a connector to move its entry. Select a part for size handles; drag the background to rotate.'
        : 'Drag to rotate. Shift-drag to pan; scroll or pinch to zoom.');
    const number = $('edit-value');
    number.hidden = !Number.isFinite(data.value);
    number.textContent = Number.isFinite(data.value) ? formatEditValue(data.value, data.unit, data.parameter) : '';
    $('edit-limit').hidden = !data.limited;
    for (const el of all('[data-control]'))
      el.classList.toggle('direct-active', !!data.parameter && el.dataset.control === data.parameter);
    if (lastDirectStatus?.dragging && !data.dragging)
      $('edit-announcement').textContent = (data.label || 'Edit') + ' complete.';
    lastDirectStatus = data;
  }
  function setEditMode(enabled) {
    directEnabled = !!enabled && state.view !== 'stability';
    if (directEnabled && appearance.spin) setAppearance({ spin: false });
    if (directEditor) directEditor.setEnabled(directEnabled);
    else
      directStatus({
        enabled: directEnabled,
        label: directEnabled ? 'Edit the sculpture' : 'Rotate the view',
        canUndo: false,
        canRedo: false,
      });
  }
  function cancelDirectDrag() {
    if (directEditor) directEditor.cancel();
  }
  function prepareExternalEdit() {
    if (directEditor) {
      directEditor.cancel();
      directEditor.clearHistory();
    }
  }

  const canonical = (value) =>
    Array.isArray(value)
      ? value.map(canonical)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((k) => [k, canonical(value[k])]),
          )
        : value;
  const stableValue = (value) => JSON.stringify(canonical(value));
  function physicalSignature(value) {
    return stableValue(OptimizerPanel ? OptimizerPanel.physicalState(value) : value);
  }
  function currentWarningMessages() {
    if (!scene) return [];
    const warnings = [...scene.warnings];
    if (engravingMetrics?.outsideArea > 1e-5)
      warnings.push(
        'The engraving footprint extends outside the base. Adjust the edge inset or letter height before cutting.',
      );
    if (engravingMetrics?.throughSlotArea > 1e-5)
      warnings.push(
        'The engraving footprint crosses a through-slot in the upper base. Adjust its position or letter height before cutting.',
      );
    const threshold = Number.isFinite(state.edgeWarn) ? state.edgeWarn : 2,
      thin = (scene.edgeClearance || [])
        .filter((part) => Number.isFinite(part.minimum) && part.minimum < threshold - 1e-7)
        .sort((a, b) => a.minimum - b.minimum);
    if (thin.length)
      warnings.push(
        'Thin wood beside a pocket: ' +
          thin
            .map((part) => (part.label || part.part || 'Wood part') + ' — ' + fmt(part.minimum, 3) + ' mm remaining')
            .join('; ') +
          '. Warning threshold: ' +
          fmt(threshold, 2) +
          ' mm. Thin strips may char or burn during laser machining.',
      );
    return warnings;
  }
  function warningRecords(warnings = currentWarningMessages()) {
    if (!scene || !WarningFixes) return warnings.map((message) => ({ code: message, message, fixes: [] }));
    const key = physicalSignature(state) + '|' + stableValue(warnings);
    if (warningFixCache?.key === key) return warningFixCache.records;
    const records = WarningFixes.propose(clone(state), { ...scene, warnings }, { sanitize: (raw) => sanitize(raw) });
    warningFixCache = { key, records };
    return records;
  }
  function changeLabel(change) {
    const value = (n) =>
      typeof n === 'boolean'
        ? n
          ? 'on'
          : 'off'
        : change.key === 'screwPairs' || change.unit === 'pairs'
          ? String(n)
          : change.key.endsWith('Angle') || change.unit === '°'
            ? fmt(n, 2) + '°'
            : typeof n === 'number'
              ? formatDimension(n, 3)
              : String(n);
    return (change.label || change.key) + ': ' + value(change.from) + ' → ' + value(change.to);
  }
  function fixButtonLabel(fix) {
    return (
      'Change ' +
      (fix.changes || [{ key: fix.key, label: fix.label, from: fix.from, to: fix.to }]).map(changeLabel).join('; ')
    );
  }
  function syncFixFeedback() {
    const box = $('warning-fix-feedback');
    if (!box) return;
    if (lastWarningFix && physicalSignature(state) !== lastWarningFix.afterSignature) lastWarningFix = null;
    box.hidden = !lastWarningFix;
    if (lastWarningFix)
      $('warning-fix-status').textContent = 'Applied: ' + lastWarningFix.changes.map(changeLabel).join('; ');
  }
  function renderWarnings(warnings) {
    const box = $('warnings');
    if (!box) return;
    box.replaceChildren();
    warningFixRecords = warningRecords(warnings);
    for (const message of warnings) {
      const row = document.createElement('div'),
        p = document.createElement('p');
      row.className = 'warning-item';
      p.textContent = message.replace(/(-?\d+(?:\.\d+)?) mm\b/g, (_, n) => formatDimension(Number(n), 2));
      row.appendChild(p);
      const record = warningFixRecords.find((r) => r.message === message);
      if (record?.fixes?.length) {
        const actions = document.createElement('div');
        actions.className = 'warning-actions';
        for (const fix of record.fixes) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'warning-fix';
          button.dataset.warningCode = record.code;
          button.dataset.warningFix = fix.id;
          button.textContent = fixButtonLabel(fix);
          if (fix.note) button.title = fix.note;
          button.addEventListener('click', () => applyWarningFix(fix.id, clone(fix)));
          actions.appendChild(button);
        }
        row.appendChild(actions);
      }
      box.appendChild(row);
    }
    box.hidden = warnings.length === 0;
    syncFixFeedback();
  }
  function checkedPatch(patch) {
    const proposed = { ...clone(state), ...clone(patch), concept: 'custom' },
      checked = sanitize(clone(proposed));
    for (const key of new Set([...Object.keys(proposed), ...Object.keys(checked)])) {
      const a = proposed[key],
        b = checked[key],
        equal =
          typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-8 : stableValue(a) === stableValue(b);
      if (!equal)
        return {
          valid: false,
          reason: 'This change also requires adjusting ' + key + '. The listed fix was not applied.',
        };
    }
    return { valid: true, state: checked };
  }
  function applyWarningFix(id, expected) {
    prepareExternalEdit();
    if (timer) rebuild(false);
    const records = warningRecords(),
      record = records.find((r) => r.fixes?.some((f) => f.id === id)),
      fix = record?.fixes?.find((f) => f.id === id);
    if (
      !fix ||
      (expected &&
        (stableValue(fix.patch) !== stableValue(expected.patch) ||
          stableValue(fix.changes) !== stableValue(expected.changes)))
    ) {
      notify('That warning has changed. Use the updated fix button.');
      return { valid: false, reason: 'The warning or proposed values changed.' };
    }
    const checked = checkedPatch(fix.patch);
    if (!checked.valid) {
      notify(checked.reason);
      return checked;
    }
    const before = clone(state),
      previousFeedback = lastWarningFix;
    lastWarningFix = null;
    state = checked.state;
    warningFixCache = null;
    sync(false);
    rebuild(false);
    if (warningRecords().some((r) => r.code === record.code)) {
      state = before;
      warningFixCache = null;
      lastWarningFix = previousFeedback;
      sync(false);
      rebuild(false);
      const reason = 'This change did not resolve the warning, so the previous dimensions were restored.';
      notify(reason);
      return { valid: false, reason };
    }
    const inverse = Object.fromEntries(Object.keys(fix.patch).map((k) => [k, before[k]]));
    lastWarningFix = { patch: inverse, afterSignature: physicalSignature(state), changes: clone(fix.changes || []) };
    syncFixFeedback();
    notify('Warning resolved. You can undo this change below the warning list.');
    return { valid: true, state: clone(state), fix: clone(fix) };
  }
  function undoWarningFix() {
    if (!lastWarningFix || physicalSignature(state) !== lastWarningFix.afterSignature) {
      lastWarningFix = null;
      syncFixFeedback();
      return { valid: false, reason: 'The design changed after the fix.' };
    }
    prepareExternalEdit();
    const checked = checkedPatch(lastWarningFix.patch);
    if (!checked.valid) {
      notify(checked.reason);
      return checked;
    }
    state = checked.state;
    lastWarningFix = null;
    warningFixCache = null;
    sync(false);
    rebuild(false);
    notify('Warning fix undone.');
    return { valid: true, state: clone(state) };
  }
  function setProportionalBaseDepth() {
    prepareExternalEdit();
    const wanted = 3 * (state.wood + (state.matchFaces ? state.wood : state.backWood)),
      checked = checkedPatch({ baseDepth: wanted });
    if (!checked.valid) {
      notify('The current hardware or joint needs a different base depth. ' + checked.reason);
      return checked;
    }
    state = checked.state;
    sync(false);
    rebuild(true);
    return { valid: true, state: clone(state) };
  }

  // Apply only the proposed dimensions, then verify the ordinary UI sanitizer
  // has not changed any locked value. Presentation state belongs to the user.
  function applyOptimizedProposal({ candidate, keys, expected }) {
    const stable = (value) =>
      JSON.stringify(
        value && typeof value === 'object'
          ? Object.fromEntries(
              Object.keys(value)
                .sort()
                .map((k) => [k, value[k]]),
            )
          : value,
      );
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const physical = (s) => OptimizerPanel.physicalState(s);
    if (state.logo !== 'rp' || !Array.isArray(keys) || keys.some((k) => !OptimizerPanel.keys.includes(k)))
      return { valid: false, reason: 'Only the RP search dimensions can be applied.' };
    if (stable(physical(state)) !== stable(physical(expected)))
      return { valid: false, reason: 'The design changed after the proposal was selected. Run a new search.' };
    prepareExternalEdit();
    if (stable(physical(state)) !== stable(physical(expected)))
      return { valid: false, reason: 'A canvas edit was still in progress. Run the search again after completing it.' };
    const before = clone(state),
      proposed = { ...before };
    for (const key of keys) {
      if (!Number.isFinite(candidate[key]))
        return { valid: false, reason: 'The proposal contains an invalid ' + key + '.' };
      proposed[key] = candidate[key];
    }
    const checked = sanitize(clone(proposed));
    for (const key of new Set([...Object.keys(proposed), ...Object.keys(checked)])) {
      const a = proposed[key],
        b = checked[key],
        equal = typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-8 : same(a, b);
      if (!equal)
        return {
          valid: false,
          reason: 'This proposal would also change ' + key + '. It was not applied; the parameter locks are preserved.',
        };
    }
    state = checked;
    sync();
    rebuild(true);
    return { valid: true, state: clone(state) };
  }

  function fillWoods() {
    for (const [id, target] of [
      ['logo-wood-buttons', 'woodType'],
      ['base-wood-buttons', 'baseType'],
    ]) {
      const box = $(id);
      if (!box) continue;
      for (const [key, wood] of Object.entries(LogoModel.woods)) {
        const button = document.createElement('button'),
          swatch = document.createElement('span');
        button.type = 'button';
        button.className = 'wood-button';
        button.dataset.woodTarget = target;
        button.dataset.wood = key;
        button.setAttribute('aria-label', (target === 'woodType' ? 'Logo wood: ' : 'Base wood: ') + wood.label);
        button.setAttribute('aria-pressed', 'false');
        button.title = wood.label;
        swatch.className = 'wood-chip';
        swatch.setAttribute('aria-hidden', 'true');
        swatch.style.background = 'rgb(' + wood.color.map((v) => Math.round(v * 255)).join(',') + ')';
        button.appendChild(swatch);
        box.appendChild(button);
        paletteButtons.push(button);
        button.addEventListener('click', () => {
          if (target === 'woodType') state.mixedWoods = false;
          change(target, key);
        });
      }
    }
  }
  function woodSummary(group) {
    const ids = LogoModel.woodParts(state.logo)
      .filter((p) => p.group === group)
      .map((p) => p.key);
    const woods = [...new Set(ids.map((id) => LogoModel.resolveWood(state, id)))];
    return {
      woods,
      mixed: woods.length > 1,
      label:
        woods.length > 1
          ? 'Mixed woods'
          : LogoModel.woods[woods[0] || (group === 'base' ? state.baseType : state.woodType)].label,
    };
  }
  function changePartWood(key, value) {
    const part = LogoModel.woodParts(state.logo).find((p) => p.key === key);
    if (!part) return;
    if (value && !Object.hasOwn(LogoModel.woods, value)) return;
    prepareExternalEdit();
    const next = { ...state.partWoods };
    if (value) next[key] = value;
    else delete next[key];
    if (state.linkPartWoods && part.side === 'front') {
      const back = key.replace('front-', 'back-');
      if (value) next[back] = value;
      else delete next[back];
    }
    state.partWoods = next;
    state.concept = 'custom';
    sync();
    queue();
  }
  function setPartWoodLink(linked) {
    prepareExternalEdit();
    const next = { ...state.partWoods };
    for (const part of LogoModel.woodParts(state.logo).filter((p) => p.side === 'front'))
      next[part.key.replace('front-', 'back-')] = LogoModel.resolveWood(state, part.key);
    state.partWoods = next;
    state.linkPartWoods = linked;
    sync();
    queue();
  }
  function applyWoodMix(preset) {
    prepareExternalEdit();
    if (preset === 'reset') {
      state.partWoods = {};
      state.mixedWoods = false;
    } else {
      const woods = state.logo === 'motrpac' ? motrpacWoodPreset : ['walnut', 'limba', 'purpleheart'];
      const next = { ...state.partWoods };
      for (let i = 0; i < woods.length; i++) {
        next['front-' + i] = woods[i];
        next['back-' + i] = woods[i];
      }
      state.partWoods = next;
      state.mixedWoods = false;
      state.concept = 'custom';
    }
    sync();
    queue();
  }
  function syncPartWoodControls() {
    const box = $('part-wood-rows');
    if (!box) return;
    const signature = state.logo + '|' + state.linkPartWoods;
    if (signature !== partWoodSignature) {
      box.replaceChildren();
      partWoodRows = [];
      partWoodSignature = signature;
      const parts = LogoModel.woodParts(state.logo).filter((p) => !state.linkPartWoods || p.side !== 'back');
      for (const part of parts) {
        const row = document.createElement('div'),
          label = document.createElement('label'),
          name = document.createElement('span'),
          reference = document.createElement('span'),
          field = document.createElement('div'),
          chip = document.createElement('span'),
          select = document.createElement('select');
        row.className = 'part-wood-row';
        label.className = 'part-wood-label';
        field.className = 'part-wood-field';
        chip.className = 'part-wood-chip';
        reference.className = 'logo-reference-chip';
        const id = 'wood-part-' + part.key;
        select.setAttribute('id', id);
        select.dataset.partWood = part.key;
        label.setAttribute('for', id);
        select.setAttribute('aria-label', (state.linkPartWoods ? part.pairLabel : part.label) + ' wood');
        name.textContent = state.linkPartWoods ? part.pairLabel : part.label;
        label.append(reference, name);
        const inherit = document.createElement('option');
        inherit.value = '';
        select.appendChild(inherit);
        for (const [key, wood] of Object.entries(LogoModel.woods)) {
          const option = document.createElement('option');
          option.value = key;
          option.textContent = wood.label;
          select.appendChild(option);
        }
        select.addEventListener('change', () => changePartWood(part.key, select.value));
        chip.setAttribute('aria-hidden', 'true');
        field.append(chip, select);
        row.append(label, field);
        box.appendChild(row);
        partWoodRows.push({ part, row, reference, chip, select, inherit });
      }
    }
    for (const item of partWoodRows) {
      const { part, select, chip, reference, inherit } = item,
        wood = LogoModel.resolveWood(state, part.key),
        fallback = LogoModel.resolveWood({ ...state, partWoods: {} }, part.key);
      select.value = state.partWoods?.[part.key] || '';
      inherit.textContent = 'Default · ' + LogoModel.woods[fallback].label;
      chip.style.background = 'rgb(' + LogoModel.woods[wood].color.map((v) => Math.round(v * 255)).join(',') + ')';
      chip.title = LogoModel.woods[wood].label;
      reference.hidden = state.logo !== 'motrpac' || part.group !== 'logo';
      if (!reference.hidden) {
        const color = motrpacColorRefs[Number(part.key.split('-')[1])];
        reference.style.background = color;
        reference.title = 'Original logo color: ' + color;
        reference.setAttribute('aria-label', 'Original logo color ' + color);
      }
    }
    if ($('link-part-woods')) $('link-part-woods').checked = state.linkPartWoods;
    if ($('wood-mix-preset'))
      $('wood-mix-preset').textContent = state.logo === 'motrpac' ? 'Logo-inspired woods' : 'Contrasting woods';
    if ($('wood-mix-note'))
      $('wood-mix-note').textContent =
        state.logo === 'motrpac'
          ? 'Small colored dots show the original logo colors. Padauk, purpleheart and yellowheart echo red, purple and yellow; limba and maple are neutral substitutes for green and blue. Natural wood colors vary.'
          : 'Choose each ribbon and each base slab separately. Linked front/back halves use the same wood; unlink them to choose each face.';
  }
  function inputLimits(el, key, bound) {
    const scale = displayScale(key);
    if (el.type === 'range') {
      const span = spans[key];
      if (state[key] > span[1]) span[1] = Math.ceil(state[key] * 1.2 * 100) / 100;
      if (state[key] < span[0]) span[0] = Math.floor(state[key] * 0.8 * 100) / 100;
      const lo = Number.isFinite(bound.min) ? bound.min : Math.min(span[0], state[key]);
      const hi = Math.max(lo, Number.isFinite(bound.max) ? bound.max : Math.max(span[1], state[key]));
      el.min = String(lo * scale);
      el.max = String(hi * scale);
      el.step = key === 'screwPairs' ? '1' : 'any';
    } else if (el.type === 'number') {
      el.step = key === 'screwPairs' ? '1' : 'any';
      if (Number.isFinite(bound.min)) el.min = String(bound.min * scale);
      else el.removeAttribute('min');
      if (Number.isFinite(bound.max)) el.max = String(bound.max * scale);
      else el.removeAttribute('max');
    }
    if (Number.isFinite(bound.max))
      el.title =
        'Valid range: ' +
        (lengthKey(key)
          ? formatDimension(bound.min, 3) + ' to ' + formatDimension(bound.max, 3)
          : fmt(bound.min, 3) +
            '–' +
            fmt(bound.max, 3) +
            (key === 'screwPairs' ? ' per side' : key === 'grain' || key.endsWith('Angle') ? '°' : '%'));
    else if (lengthKey(key))
      el.title =
        'Enter ' +
        (appearance.units === 'in' ? 'inches' : 'millimetres') +
        '; the slider span expands to include the value.';
    else el.title = 'Enter an exact value; the slider span expands to include it.';
  }
  let wasAnalysisMode = false;
  function sync(sanitizeState = true) {
    const analysisMode = state.logo === 'rp' && state.view === 'stability';
    document.body.classList.toggle('stability-mode', analysisMode);
    if ($('stability-toolbar')) $('stability-toolbar').hidden = !analysisMode;
    if ($('assembled-analysis')) $('assembled-analysis').hidden = !analysisMode;
    if (analysisMode && !wasAnalysisMode && $('balance-panel')) $('balance-panel').open = true;
    wasAnalysisMode = analysisMode;
    if (analysisMode && directEnabled) setEditMode(false);
    if ($('base-depth-ratio'))
      $('base-depth-ratio').textContent =
        '3 × logo thickness: ' +
        formatDimension(3 * (state.wood + (state.matchFaces ? state.wood : state.backWood)), 3);
    if (sanitizeState) state = sanitize(state);
    const bounds = limits(state);
    for (const el of all('[data-bind]')) {
      const key = el.dataset.bind;
      if (bounds[key]) inputLimits(el, key, bounds[key]);
      if (el.type === 'checkbox') el.checked = !!state[key];
      else el.value = typeof state[key] === 'number' ? Number((state[key] * displayScale(key)).toFixed(8)) : state[key];
      el.disabled =
        (analysisMode && ['showFront', 'showBack', 'showBase', 'showMetal'].includes(key)) ||
        (state.logo === 'motrpac' &&
          (['web', 'hexSize', 'clearance', 'keyWidth'].includes(key) || [...coreFields, ...webFields].includes(key))) ||
        (key === 'backWood' && state.matchFaces) ||
        (key === 'upperWood' && state.matchBase) ||
        (key === 'postWidth' && state.matchPost) ||
        (key === 'slotFill' && state.baseJoint !== 'end') ||
        (entryKeys.includes(key) && !entryActive(state, key)) ||
        (hardwareFields.includes(key) && !state.baseScrews) ||
        (key === 'matchHardwareInsets' && !state.baseScrews) ||
        (key === 'hardwareSideInset' && state.matchHardwareInsets);
    }
    for (const el of all('[data-limit-note]')) {
      const key = el.dataset.limitNote,
        bound = bounds[key];
      const atMax = bound && Number.isFinite(bound.max) && Math.abs(state[key] - bound.max) < 0.005;
      const atMin = bound && Number.isFinite(bound.min) && Math.abs(state[key] - bound.min) < 0.005;
      el.textContent = atMax ? 'Maximum for this geometry' : atMin ? 'Minimum for this geometry' : '';
      el.hidden = !atMax && !atMin;
    }
    const logoWoods = woodSummary('logo'),
      baseWoods = woodSummary('base');
    for (const b of paletteButtons) {
      const summary = b.dataset.woodTarget === 'woodType' ? logoWoods : baseWoods;
      b.setAttribute('aria-pressed', String(!summary.mixed && summary.woods[0] === b.dataset.wood));
    }
    for (const [id, key] of [
      ['logo-wood-info', 'woodType'],
      ['base-wood-info', 'baseType'],
    ]) {
      const info = $(id);
      if (!info) continue;
      const summary = key === 'woodType' ? logoWoods : baseWoods;
      info.textContent = summary.mixed
        ? 'Mixed woods · per-part choices below'
        : summary.label + ' · ' + (woodAppearance[summary.woods[0] || state[key]] || '');
      info.title = info.textContent;
    }
    for (const b of all('[data-choice]'))
      b.setAttribute('aria-pressed', String(state[b.dataset.choice] === b.dataset.value));
    for (const el of all('[data-angle-control]'))
      el.hidden = !entryActive(state, angleEntries[el.dataset.angleControl]);
    const angleNote = $('connector-style-note');
    if (angleNote) angleNote.hidden = !(state.logo === 'rp' && state.leftBridge !== 'lower');
    if ($('hardwareEndInset-label'))
      $('hardwareEndInset-label').textContent = state.matchHardwareInsets
        ? 'Edge offset · hole center'
        : 'End offset · hole center';
    $('explode').value = state.explode;
    $('explode-value').textContent = Math.round(state.explode) + '%';
    if ($('separation-label'))
      $('separation-label').textContent = isInspection(state.view) ? 'Space between pieces' : 'Separation';
    for (const b of all('[data-logo]')) b.setAttribute('aria-pressed', String(b.dataset.logo === state.logo));
    for (const b of all('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === state.view));
    for (const b of all('[data-concept]')) b.setAttribute('aria-pressed', String(b.dataset.concept === state.concept));
    for (const el of all('.rp-only')) el.hidden = state.logo !== 'rp';
    for (const el of all('.m-only')) el.hidden = state.logo !== 'motrpac';
    for (const b of all('[data-motrpac-display]'))
      b.setAttribute('aria-pressed', String(b.dataset.motrpacDisplay === appearance.motrpacDisplay));
    for (const el of all('[data-entry-control]')) el.hidden = !entryActive(state, el.dataset.entryControl);
    for (const b of all('[data-core-choice]'))
      b.setAttribute('aria-pressed', String(b.dataset.coreChoice === appearance.corePart));
    for (const el of all('[data-core-controls]'))
      el.hidden = state.logo !== 'rp' || el.dataset.coreControls !== appearance.corePart;
    for (const el of all('[data-unit-for]')) el.textContent = appearance.units === 'in' ? 'in' : 'mm';
    for (const el of all('[data-secondary-unit]')) {
      el.hidden = appearance.units !== 'both';
      el.textContent = fmt(state[el.dataset.secondaryUnit] / 25.4, 4) + ' in';
    }
    for (const el of all('[data-length]')) el.textContent = formatDimension(Number(el.dataset.length), 3);
    for (const b of all('[data-unit-choice]'))
      b.setAttribute('aria-pressed', String(b.dataset.unitChoice === appearance.units));
    $('units-hint').textContent =
      appearance.units === 'both'
        ? 'Exact inputs use mm; inch equivalents appear below.'
        : appearance.units === 'in'
          ? 'Exact inputs and sliders use inches.'
          : 'Type a value for an exact dimension in mm.';
    $('concepts').hidden = state.logo !== 'rp';
    $('rp-construction').hidden = state.logo !== 'rp';
    $('m-construction').hidden = state.logo !== 'motrpac';
    $('source-note').textContent =
      state.logo === 'rp' ? 'Exact outline from your SVG' : 'Matched V2 cut geometry · Drive source';
    $('source-note').classList.toggle('approx', false);
    $('top-swatch').style.background =
      'rgb(' + LogoModel.woods[state.woodType].color.map((v) => Math.round(v * 255)).join(',') + ')';
    $('base-swatch').style.background =
      'rgb(' + LogoModel.woods[state.baseType].color.map((v) => Math.round(v * 255)).join(',') + ')';
    syncGroundControl();
    syncPartWoodControls();
  }
  function textTexture() {
    const lines = state.textLayout === 'stacked' ? ['RETHINK', 'PRIORITIES'] : ['RETHINK PRIORITIES'];
    const c = document.createElement('canvas');
    let ctx = c.getContext('2d');
    const font = '600 120px Arial, Helvetica, sans-serif';
    ctx.font = font;
    const cap = ctx.measureText('H').actualBoundingBoxAscent || 86,
      tracking = 8,
      gap = cap * 0.57,
      pad = 8;
    const measure = (line) =>
      Array.from(line).reduce((n, ch) => n + ctx.measureText(ch).width, 0) + (line.length - 1) * tracking;
    const sizes = lines.map(measure),
      width = Math.ceil(Math.max(...sizes) + 2 * pad),
      height = Math.ceil(lines.length * cap + (lines.length - 1) * gap + 2 * pad);
    c.width = width;
    c.height = height;
    ctx = c.getContext('2d');
    ctx.font = font;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#33251b';
    for (let j = 0; j < lines.length; j++) {
      let x = pad;
      const y = pad + cap + j * (cap + gap);
      for (const ch of lines[j]) {
        ctx.fillText(ch, x, y);
        x += ctx.measureText(ch).width + tracking;
      }
    }
    let mmPerPixel = state.textHeight / cap,
      w = width * mmPerPixel,
      h = height * mmPerPixel;
    const z1 = state.baseDepth / 2 - state.textInset,
      margin = 7;
    let half = state.baseWidth / 2;
    if (state.baseShape === 'oval')
      half *= Math.sqrt(Math.max(0.01, 1 - Math.pow(Math.max(0, z1) / (state.baseDepth / 2), 2)));
    if (state.baseShape === 'chamfered') {
      const co = Math.min(9, state.baseDepth / 5);
      half -= Math.max(0, z1 - (state.baseDepth / 2 - co));
    }
    if (state.baseShape === 'rounded' && z1 > state.baseDepth / 2 - 7) {
      const y = z1 - (state.baseDepth / 2 - 7);
      half = state.baseWidth / 2 - 7 + Math.sqrt(Math.max(0, 49 - y * y));
    }
    const available = Math.max(10, 2 * half - 2 * margin),
      factor = Math.min(1, available / w);
    w *= factor;
    h *= factor;
    let x0 = state.textCorner === 'right' ? half - margin - w : state.textCorner === 'left' ? -half + margin : -w / 2;
    const x1 = x0 + w,
      z0 = z1 - h,
      y = scene.engraving.y;
    const p0 = [x0, y, z0],
      p1 = [x0, y, z1],
      p2 = [x1, y, z1],
      p3 = [x1, y, z0];
    const positions = [...p0, ...p1, ...p2, ...p0, ...p2, ...p3];
    const normals = Array.from({ length: 6 }, () => [0, 1, 0]).flat(),
      uvs = [0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1];
    const footprint = [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ],
      outsideArea = Solid2D.region([footprint], [LogoModel.baseOutline(state)]).area;
    const throughSlotArea = Math.max(
      0,
      Solid2D.region([footprint]).area -
        Solid2D.region([footprint], LogoModel.baseHardwareContext(state).stemSlots).area,
    );
    engravingMetrics = { capital: state.textHeight * factor, w, h, factor, outsideArea, throughSlotArea };
    scene.info.engraving = {
      capitalHeight: engravingMetrics.capital,
      width: w,
      height: h,
      withinBase: outsideArea < 1e-5 && throughSlotArea < 1e-5,
      outsideArea,
      throughSlotArea,
    };
    updateEngravingReadout();
    return {
      id: 'engraving',
      parentId: 'base-top',
      label: 'RETHINK PRIORITIES · surface engraving preview',
      positions,
      normals,
      uvs,
      offset: scene.engraving.offset,
      visible: scene.engraving.visible,
      material: { kind: 'dark', color: [1, 1, 1], texture: c },
      polygonOffset: true,
    };
  }
  function captureFabricationWordmark() {
    if (state.logo !== 'rp' || !state.wordmark || !scene?.engraving) return null;
    const mesh = textTexture(),
      texture = mesh.material.texture;
    if (scene.info?.engraving?.withinBase === false)
      throw new Error(
        'The wordmark crosses the base outline or a through-slot. Adjust it before adding this design to the batch.',
      );
    const output = document.createElement('canvas');
    output.width = texture.width;
    output.height = texture.height;
    const ctx = output.getContext('2d');
    ctx.drawImage(texture, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, output.width, output.height);
    const xs = [],
      zs = [];
    for (let i = 0; i < mesh.positions.length; i += 3) {
      xs.push(mesh.positions[i]);
      zs.push(mesh.positions[i + 2]);
    }
    return {
      dataUrl: output.toDataURL('image/png'),
      xMinMm: Math.min(...xs),
      xMaxMm: Math.max(...xs),
      zMinMm: Math.min(...zs),
      zMaxMm: Math.max(...zs),
      widthMm: Math.max(...xs) - Math.min(...xs),
      heightMm: Math.max(...zs) - Math.min(...zs),
    };
  }
  function prepareFabrication() {
    cancelDirectDrag();
    if (timer) rebuild();
  }

  function updateReadout() {
    const i = scene.info,
      isM = state.logo === 'motrpac';
    $('model-title').textContent = isM
      ? 'MoTrPAC · two-face sandwich'
      : LogoModel.presets[state.concept]?.name || 'Custom RP study';
    const upper = woodSummary('logo').label;
    $('model-subtitle').textContent =
      upper +
      (isM ? '' : ' · ' + woodSummary('base').label) +
      ' · ' +
      (state.metalType === 'dark' ? 'dark steel' : state.metalType);
    $('dim-width').textContent = appearance.units === 'in' ? fmt(i.width / 25.4, 3) + ' in' : fmt(i.width, 1) + ' mm';
    $('dim-inch').hidden = appearance.units !== 'both';
    $('dim-inch').textContent = fmt(i.width / 25.4, 3) + ' in';
    $('dim-height').textContent = formatDimension(i.assembledHeight, 1);
    $('dim-base').textContent = isM
      ? appearance.motrpacDisplay === 'flat'
        ? 'Thickness when lying flat'
        : 'Logo height; wall-mounted orientation'
      : formatSize([state.baseWidth, state.baseDepth], 1) + ' base';
    $('dim-parts').textContent =
      i.woodPieces + ' wood + 1 frame' + (state.logo === 'rp' && state.baseScrews ? ' + fasteners' : '');
    $('dim-pocket').textContent = formatDimension(i.uprightPocket, 3) + ' face recesses';
    $('pocket-info').textContent =
      (isM ? 'Face recesses ' : 'Upright recesses ') +
      formatDimension(i.uprightPocket, 3) +
      ' deep' +
      (!isM ? ' · base recesses ' + formatDimension(i.basePocket, 3) + ' deep.' : '.');
    if ($('base-fit-readout'))
      $('base-fit-readout').textContent =
        'Nominal rail clearance: ' +
        formatDimension(state.clearance, 5) +
        ' on each side; ' +
        formatDimension(state.depthAllowance, 5) +
        ' total above/below. These are design allowances. Dry-fit first; optional base shims are planned below. Glued logo pieces have no shim allowance in the cutting list.';
    if (!isM)
      $('stock-fit-note').textContent =
        'At this logo size, the main ribbon needs a blank at least ' +
        formatDimension(i.minMainBlankWidth, 1) +
        ' wide, even when rotated, before edge clearance.' +
        (i.minMainBlankWidth > 101.6
          ? ' It will not fit whole across a 4-inch board.'
          : ' A 4-inch board leaves only ' +
            formatDimension((101.6 - i.minMainBlankWidth) / 2, 1) +
            ' per side at the narrowest orientation.');
    $('material-note').textContent =
      formatDimension(state.metal, 3) +
      ' sheet × ' +
      formatDimension(state.web, 3) +
      ' web' +
      (Math.abs(state.metal - state.web) < 0.01 ? ' — square section.' : '.') +
      (isM
        ? ' Web, hex size and side clearance follow the matched source and scale with logo width. Wood stem / metal web ratio: 2.85.'
        : ' ' +
          coreNames[appearance.corePart] +
          ': ' +
          formatDimension(state[appearance.corePart + 'CoreLength'], 2) +
          ' internal run × ' +
          formatDimension(state[appearance.corePart + 'CoreWidth'], 2) +
          ' wide, with a ' +
          fmt(state[appearance.corePart + 'CoreAngle'], 1) +
          '° entry flare. The widened section continues along the wood. Wood color and grain are illustrative.');
    const modes = {
      stability:
        'Complete assembled RP model. The overlay marks the weakest tipping edge; the side panel shows the ideal lean angle and illustrative everyday-object comparisons.',
      assembled: isM
        ? 'Five wood components per face enclose the continuous metal M.'
        : state.baseJoint === 'end'
          ? 'The metal is centered in the base depth. Its exposed strip runs only from the post to the near short end.'
          : 'The metal is centered in the base depth; the rail is captured between the horizontal wood layers.',
      exploded: isM
        ? 'Front and rear faces separate along the thickness of the metal.'
        : 'Logo faces separate front to back; base slabs and blue optional shim stacks separate to expose the concealed rail. Shim dimensions are actual size; only separation is enlarged.',
      pockets:
        'Every wooden half is laid out separately, with its recessed inner face toward you. Front/back pairs and both base pieces are included.',
      layout:
        'Every part is laid out side by side for inspection. Wooden pockets face forward; the metal frame, base hardware and planned shim stacks appear separately.',
      metal:
        'One continuous flat insert with flared entries and wider concealed runs; the base rail and upright frame share the same plane.',
    };
    if (isM && state.view === 'assembled')
      modes.assembled =
        appearance.motrpacDisplay === 'flat'
          ? 'MoTrPAC lies flat with its broad rear wooden faces on the surface.'
          : 'MoTrPAC is shown in its wall-mounted orientation. Hanging hardware is not modeled.';
    if (isM && state.view === 'metal')
      modes.metal = 'One continuous flat M, with hex keys to register the circular wood components.';
    if (isM && state.view === 'pockets')
      modes.pockets =
        'All ten wooden faces are laid out in pairs with their hex recesses and channels facing you. Turn on Metal insert to add the separate matching frame.';
    $('readout').textContent = modes[state.view];
    if ($('hardware-readout'))
      $('hardware-readout').textContent = state.baseScrews
        ? state.screwPairs * 2 +
          ' screws total · ' +
          state.screwPairs +
          ' per side of the pocket. Each pair is mirrored across the pocket; ' +
          (state.screwPairs === 1
            ? 'the pair sits at the middle of the base.'
            : 'the pairs are evenly spaced between the two end offsets.')
        : 'Base fasteners are hidden and their bores are removed from the model.';
    if ($('hardware-position-readout'))
      $('hardware-position-readout').textContent =
        (state.screwPairs === 1
          ? 'One pair centered lengthwise; '
          : 'Hole centers: ' + formatDimension(state.hardwareEndInset, 2) + ' from each end; ') +
        formatDimension(state.hardwareSideInset, 2) +
        ' from each long edge.' +
        (state.matchHardwareInsets ? ' Equal offsets linked.' : '');
    if ($('layout-key')) {
      const groups = scene.layoutParts || [];
      $('layout-key').hidden = !isInspection(state.view);
      $('layout-key').textContent = groups.length
        ? groups.map((p, i) => i + 1 + '. ' + (p.label || p.id || p.group)).join(' · ')
        : '';
    }
    const warn = currentWarningMessages();
    const edgeChecks = (scene.edgeClearance || [])
      .filter((part) => Number.isFinite(part.minimum))
      .sort((a, b) => a.minimum - b.minimum);
    const minEdge = Number.isFinite(i.minEdgeWood) ? i.minEdgeWood : edgeChecks[0]?.minimum;
    const threshold = Number.isFinite(state.edgeWarn) ? state.edgeWarn : 2;
    const thin = edgeChecks.filter((part) => part.minimum < threshold - 1e-7);
    const measure = $('edge-clearance-readout');
    measure.textContent = Number.isFinite(minEdge)
      ? 'Narrowest pocket-side wood: ' +
        formatDimension(minEdge, 3) +
        (edgeChecks[0]?.label ? ' · ' + edgeChecks[0].label : '') +
        '.'
      : 'No pocket-edge measurement is available for this shape.';
    measure.classList.toggle('has-risk', thin.length > 0);
    const risk = $('edge-risk-status');
    risk.hidden = thin.length === 0;
    risk.textContent = thin.length
      ? 'Below your ' +
        formatDimension(threshold, 2) +
        ' warning threshold. Thin strips of wood may char or burn during laser machining.'
      : '';
    renderWarnings(warn);
  }
  function rebuild(fit = false) {
    clearTimeout(timer);
    timer = 0;
    try {
      const inspect = isInspection(state.view),
        drawState = inspect
          ? { ...state, view: 'exploded', explode: 0 }
          : state.view === 'stability'
            ? {
                ...state,
                view: 'assembled',
                explode: 0,
                showFront: true,
                showBack: true,
                showBase: true,
                showMetal: true,
              }
            : state;
      const next = LogoModel.build(drawState);
      scene = DisplayModes ? DisplayModes.apply(next, state, appearance.motrpacDisplay) : next;
      if (scene.engraving && state.wordmark) scene.meshes.push(textTexture());
      else {
        engravingMetrics = null;
        updateEngravingReadout();
      }
      if (BaseShims) BaseShims.attach(scene, state, appearance);
      if (inspect && InspectionLayout) scene = InspectionLayout.apply(scene, state, state.view);
      if (viewer) {
        viewer.setOptions(effectiveAppearance());
        viewer.setScene(scene.meshes);
        if (fit || first) fitScene();
        viewer.render();
      }
      if (viewer) $('stage-error').hidden = true;
      if (balancePanel) balancePanel.refresh();
      if (analysisPanel) analysisPanel.refresh();
      if (shimPanel) shimPanel.refresh();
      updateReadout();
      if (directEditor) directEditor.refresh();
      if (optimizerPanel) optimizerPanel.refresh();
      first = false;
    } catch (error) {
      scene = null;
      if (viewer) viewer.setScene([]);
      if (balancePanel) balancePanel.refresh();
      if (analysisPanel) analysisPanel.refresh();
      if (shimPanel) shimPanel.refresh();
      const box = $('stage-error');
      box.replaceChildren();
      const h = document.createElement('h2');
      h.textContent = 'Unable to render this setup';
      const p = document.createElement('p');
      p.textContent = error.message;
      box.append(h, p);
      box.hidden = false;
      console.error(error);
    }
  }
  function queue(fit = false) {
    if (timer) return;
    timer = window.setTimeout(() => {
      timer = 0;
      rebuild(fit);
    }, 45);
  }
  function change(key, value, origin = 'controls') {
    if (key === 'edgeWarn') {
      state.edgeWarn = Math.max(0, Number(value));
      sync(false);
      if (scene) updateReadout();
      if (optimizerPanel) optimizerPanel.refresh();
      return clone(state);
    }
    if (origin !== 'direct') prepareExternalEdit();
    state[key] = value;
    if (key === 'woodType') state.mixedWoods = false;
    if (key === 'woodType' || key === 'baseType') {
      const group = key === 'woodType' ? 'logo' : 'base',
        next = { ...state.partWoods };
      for (const part of LogoModel.woodParts(state.logo).filter((p) => p.group === group)) delete next[part.key];
      state.partWoods = next;
    }
    if (
      [
        'leftEntry',
        'smallUpperEntry',
        'smallLowerEntry',
        'connectorStyle',
        ...angleKeys,
        ...coreFields,
        ...webFields,
        ...hardwareFields,
        'baseScrews',
        'matchHardwareInsets',
        'keyWidth',
        'bridge',
        'leftBridge',
        'support',
        'baseShape',
        'baseJoint',
        'stem',
        'baseWidth',
        'baseDepth',
        'woodType',
        'baseType',
      ].includes(key)
    )
      state.concept = 'custom';
    state = sanitize(state, key);
    sync();
    queue();
    return clone(state);
  }
  function fitScene() {
    if (viewer && scene?.meshes?.length) viewer.fit(LogoModel.bounds(scene.meshes));
  }
  function setView(view) {
    if (!enums.view.includes(view)) return;
    if (state.logo === 'motrpac' && view === 'stability') view = 'assembled';
    if (directEditor) directEditor.cancel();
    const wasInspection = isInspection(state.view),
      wasAnalysis = state.view === 'stability';
    if (viewer && !wasInspection && isInspection(view)) spatialCamera = viewer.getState();
    state.view = view;
    state.showFront = true;
    state.showBack = true;
    state.showBase = true;
    state.showMetal = view !== 'pockets';
    state.explode = view === 'exploded' ? 100 : 0;
    if (view === 'stability') setEditMode(false);
    sync();
    rebuild(true);
    if (viewer) {
      if (isInspection(view)) {
        viewer.setCameraPreset('front');
        updateCamera('front');
      } else if (wasInspection) {
        if (spatialCamera) viewer.setState(spatialCamera);
        else setPresentationCamera('perspective');
        updateCamera('perspective');
      }
      viewer.resize();
      fitScene();
      if (wasAnalysis !== (view === 'stability'))
        requestAnimationFrame(() => {
          if (viewer && scene) {
            viewer.resize();
            fitScene();
          }
        });
    }
  }
  function showShimPlan() {
    setView('exploded');
    const section = $('joint-section');
    if (section) {
      section.open = true;
      section.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
  function fullBalanceReport(text = balancePanel?.reportText() || '') {
    return (
      text +
      (state.logo === 'rp'
        ? '\n\n' + (analysisPanel?.reportText() || '') + '\n\n' + (shimPanel?.reportText() || '')
        : '')
    );
  }
  function viewTippingEdge() {
    const angle = balancePanel?.getStability()?.weakest?.angleDeg;
    if (!viewer || !Number.isFinite(angle)) return;
    cancelDirectDrag();
    setAppearance({ spin: false });
    viewer.setState({ yaw: (angle * Math.PI) / 180 - Math.PI / 2, pitch: 0.08, orthographic: true });
    fitScene();
    updateCamera('');
  }
  function chooseLogo(logo) {
    if (logo === state.logo) return;
    prepareExternalEdit();
    saved[state.logo] = clone(state);
    state = saved[logo] || initialState(logo);
    sync();
    rebuild(true);
    if (viewer) {
      const preset = isInspection(state.view) ? 'front' : 'perspective';
      setPresentationCamera(preset);
      updateCamera(preset);
      fitScene();
    }
  }
  function updateCamera(name) {
    for (const b of all('[data-camera]')) b.setAttribute('aria-pressed', String(b.dataset.camera === name));
  }
  function download(blob, name) {
    const url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function saveSetup() {
    const obj = {
      format: 'logo-workshop-setup',
      version: 1,
      modelRevision: 'studio-v27-stock-planning-and-reusable-offcuts',
      savedAt: new Date().toISOString(),
      state,
      savedModels: saved,
      appearance,
      fabrication: fabricationPanel?.getData(),
      camera: viewer ? viewer.getState() : null,
      source: scene?.info.source,
      dimensions: scene?.info,
      note: 'Design study. Pocket depths need material-specific calibration; mass and static stability use editable density estimates.',
    };
    download(
      new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }),
      state.logo + '_sculpture_setup.json',
    );
    notify('Setup saved.');
  }
  function setAppearance(raw) {
    const previousMDisplay = appearance.motrpacDisplay,
      previousShimSignature = JSON.stringify([
        appearance.shimThicknessMm,
        appearance.shimEnabled,
        appearance.showShims,
      ]);
    if (OptimizerPanel && Object.hasOwn(raw, 'optimizer'))
      appearance.optimizer = OptimizerPanel.normalizeSettings({ ...appearance.optimizer, ...raw.optimizer });
    if (coreParts.includes(raw.corePart)) selectCore(raw.corePart);
    if (['mm', 'in', 'both'].includes(raw.units)) setUnits(raw.units);
    if (['daylight', 'warm', 'dark'].includes(raw.lighting)) appearance.lighting = raw.lighting;
    if (Number.isFinite(Number(raw.translucency)))
      appearance.translucency = Math.max(0, Math.min(100, Number(raw.translucency)));
    if (Number.isFinite(Number(raw.exposure)))
      appearance.exposure = Math.max(0.65, Math.min(1.45, Number(raw.exposure)));
    for (const k of ['ground', 'spin']) if (typeof raw[k] === 'boolean') appearance[k] = raw[k];
    for (const k of ['showBalance', 'showStability', 'showShims', 'shimEnabled', 'frictionEnabled'])
      if (typeof raw[k] === 'boolean') appearance[k] = raw[k];
    if (Number.isFinite(raw.shimThicknessMm) && raw.shimThicknessMm >= 0.001 && raw.shimThicknessMm <= 5)
      appearance.shimThicknessMm = raw.shimThicknessMm;
    if (['flat', 'wall'].includes(raw.motrpacDisplay)) appearance.motrpacDisplay = raw.motrpacDisplay;
    if (Number.isFinite(raw.referenceForceN) && raw.referenceForceN > 0 && raw.referenceForceN <= 1e6)
      appearance.referenceForceN = raw.referenceForceN;
    if (Number.isFinite(raw.reserveTarget) && raw.reserveTarget >= 1 && raw.reserveTarget <= 1e6)
      appearance.reserveTarget = raw.reserveTarget;
    if (['weakest', 'selected'].includes(raw.reserveScope)) appearance.reserveScope = raw.reserveScope;
    for (const b of all('[data-motrpac-display]'))
      b.setAttribute('aria-pressed', String(b.dataset.motrpacDisplay === appearance.motrpacDisplay));
    if (Number.isFinite(raw.pushPercent)) appearance.pushPercent = Math.max(1, Math.min(100, raw.pushPercent));
    if (Number.isFinite(raw.pushAngle)) appearance.pushAngle = Math.max(0, Math.min(360, raw.pushAngle));
    if (Number.isFinite(raw.frictionCoefficient)) appearance.frictionCoefficient = Math.max(0, raw.frictionCoefficient);
    if (Object.hasOwn(raw, 'densityOverrides')) {
      const values = {};
      if (raw.densityOverrides && typeof raw.densityOverrides === 'object')
        for (const [k, v] of Object.entries(raw.densityOverrides))
          if (Object.hasOwn(MaterialDensities.defaults, k) && Number.isFinite(v) && v >= 1 && v <= 30000) values[k] = v;
      appearance.densityOverrides = values;
    }
    for (const b of all('[data-appearance-choice]'))
      b.setAttribute('aria-pressed', String(appearance[b.dataset.appearanceChoice] === b.dataset.value));
    for (const id of ['exposure', 'exposure-value'])
      if ($(id)) $(id).value = String(Number((appearance.exposure * 100).toFixed(2)));
    syncGroundControl();
    if ($('auto-spin')) $('auto-spin').setAttribute('aria-pressed', String(appearance.spin));
    const stage = all('.stage')[0];
    if (stage) stage.classList.toggle('dark-stage', appearance.lighting === 'dark');
    for (const id of ['translucency', 'translucency-value'])
      if ($(id)) $(id).value = String(Number(appearance.translucency.toFixed(1)));
    if (viewer) viewer.setOptions(effectiveAppearance());
    if (previousMDisplay !== appearance.motrpacDisplay && state.logo === 'motrpac' && scene) {
      cancelDirectDrag();
      spatialCamera = null;
      rebuild(true);
      if (state.view === 'assembled') {
        setPresentationCamera('perspective');
        if (viewer) fitScene();
        updateCamera('perspective');
      }
    } else if (
      previousShimSignature !==
        JSON.stringify([appearance.shimThicknessMm, appearance.shimEnabled, appearance.showShims]) &&
      scene
    )
      rebuild(false);
    else if (balancePanel) balancePanel.refresh();
    if (analysisPanel) analysisPanel.refresh();
    if (shimPanel) shimPanel.refresh();
    if (directEditor) directEditor.refresh();
    if (optimizerPanel) optimizerPanel.refresh();
  }
  function loadSetupObject(obj) {
    if (obj.format !== 'logo-workshop-setup' || !obj.state)
      throw new Error('Choose a setup JSON saved by Logo workshop.');
    fabricationPanel?.loadData(obj.fabrication);
    prepareExternalEdit();
    state = sanitize(obj.state);
    if (obj.savedModels)
      for (const name of ['rp', 'motrpac']) if (obj.savedModels[name]) saved[name] = sanitize(obj.savedModels[name]);
    setAppearance({
      showBalance: true,
      showStability: false,
      showShims: true,
      shimThicknessMm: 0.05,
      shimEnabled: true,
      pushPercent: 100,
      pushAngle: 0,
      frictionEnabled: false,
      frictionCoefficient: 0.4,
      densityOverrides: {},
      motrpacDisplay: 'flat',
      referenceForceN: 1,
      reserveTarget: 2,
      reserveScope: 'weakest',
      optimizer: OptimizerPanel?.defaults || {},
      ...(obj.appearance || {}),
    });
    sync();
    rebuild(true);
    if (viewer) {
      if (isInspection(state.view)) {
        viewer.setCameraPreset('front');
        fitScene();
        updateCamera('front');
      } else if (state.logo === 'motrpac' && !['flat', 'wall'].includes(obj.appearance?.motrpacDisplay)) {
        setPresentationCamera('perspective');
        fitScene();
        updateCamera('perspective');
      } else if (obj.camera) {
        const c = obj.camera;
        if (
          Array.isArray(c.target) &&
          c.target.length === 3 &&
          c.target.every(Number.isFinite) &&
          Number.isFinite(c.distance) &&
          c.distance > 0
        )
          viewer.setState(c);
        if (typeof c.spinning === 'boolean') setAppearance({ spin: c.spinning });
      }
    }
    notify('Setup loaded.');
  }
  fillWoods();
  sync();
  try {
    const background = () =>
      document.documentElement.dataset.theme === 'dark' ? [0.085, 0.105, 0.115, 1] : [0.945, 0.945, 0.922, 1];
    viewer = RP3D.create($('scene'), { ...appearance, background: background() });
    $('scene').addEventListener('webglcontextlost', () => {
      $('stage-error').textContent = '3D preview interrupted. Waiting for the graphics connection to recover.';
      $('stage-error').hidden = false;
      $('save-image').disabled = true;
    });
    $('scene').addEventListener('webglcontextrestored', () => {
      if (scene) $('stage-error').hidden = true;
      $('save-image').disabled = false;
    });
    document.addEventListener('themechange', () => viewer.setOptions({ background: background() }));
  } catch (error) {
    $('stage-error').textContent =
      '3D preview unavailable: ' + error.message + ' The stability calculations and side sketch remain available.';
    $('stage-error').hidden = false;
    $('save-image').disabled = true;
    $('stability-edge-camera').disabled = true;
    console.error(error);
  }
  setAppearance(appearance);
  if (viewer && DirectEditor) {
    directEditor = DirectEditor.create({
      canvas: $('scene'),
      overlay: $('edit-overlay'),
      viewer,
      getState: () => clone(state),
      getScene: () => scene,
      getLimits: () => limits(state),
      onChange: (key, value) => change(key, value, 'direct'),
      onRestore: (raw) => {
        state = sanitize({ ...state, ...raw });
        sync();
        rebuild(false);
        return clone(state);
      },
      onPauseSpin: () => setAppearance({ spin: false }),
      onStatus: directStatus,
      formatValue: formatEditValue,
    });
    setEditMode(true);
  }
  if (BalancePanel)
    balancePanel = BalancePanel.create({
      viewer,
      canvas: $('scene'),
      overlay: $('balance-overlay'),
      getState: () => state,
      getScene: () => scene,
      getSettings: () => appearance,
      onSettings: setAppearance,
      formatDimension,
      onAssemble: (camera) => {
        setView(state.logo === 'rp' ? 'stability' : 'assembled');
        setAppearance({ showBalance: true });
        setPresentationCamera(camera);
        fitScene();
        updateCamera(camera);
      },
      onReport: (text) => {
        download(new Blob([fullBalanceReport(text)], { type: 'text/plain' }), state.logo + '_balance_estimate.txt');
        notify('Balance report saved.');
      },
    });
  if (AssembledAnalysis)
    analysisPanel = AssembledAnalysis.create({
      getState: () => state,
      getSettings: () => appearance,
      getScene: () => scene,
      getBalance: () => balancePanel?.getBalance(),
      getStability: () => balancePanel?.getStability(),
      formatDimension,
    });
  if (ShimPanel)
    shimPanel = ShimPanel.create({
      getState: () => state,
      getSettings: () => appearance,
      getScene: () => scene,
      onSettings: setAppearance,
      onExplode: showShimPlan,
      formatDimension,
      onDownload: (text, name) => {
        download(new Blob([text], { type: 'text/plain' }), name);
        notify('Shim cut list saved.');
      },
    });
  $('stability-return')?.addEventListener('click', () => {
    setView('assembled');
    setEditMode(true);
  });
  $('stability-edge-camera')?.addEventListener('click', viewTippingEdge);
  $('stability-to-shims')?.addEventListener('click', () => {
    setAppearance({ showShims: true });
    showShimPlan();
  });
  if (OptimizerPanel)
    optimizerPanel = OptimizerPanel.create({
      getState: () => state,
      getAppearance: () => appearance,
      getEngraving: () =>
        engravingMetrics
          ? { width: engravingMetrics.w, depth: engravingMetrics.h, factor: engravingMetrics.factor }
          : null,
      onSettings: setAppearance,
      onApply: applyOptimizedProposal,
      formatDimension,
      onReport: (text) => {
        download(new Blob([text], { type: 'text/plain' }), 'rp_optimization_comparison.txt');
        notify('Optimization comparison saved.');
      },
    });
  if ($('warning-fix-undo')) $('warning-fix-undo').addEventListener('click', undoWarningFix);
  if ($('base-depth-ratio')) $('base-depth-ratio').addEventListener('click', setProportionalBaseDepth);
  $('mode-edit').addEventListener('click', () => setEditMode(true));
  $('mode-rotate').addEventListener('click', () => setEditMode(false));
  $('edit-undo').addEventListener('click', () => {
    if (directEditor) directEditor.undo();
  });
  $('edit-redo').addEventListener('click', () => {
    if (directEditor) directEditor.redo();
  });
  for (const el of all('[data-bind]')) {
    el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
      let value =
        el.type === 'checkbox' ? el.checked : el.type === 'number' || el.type === 'range' ? numericInput(el) : el.value;
      if (value === null) {
        sync(false);
        return;
      }
      if (typeof value === 'number') value /= displayScale(el.dataset.bind);
      change(el.dataset.bind, value);
    });
  }
  for (const b of all('[data-unit-choice]')) b.addEventListener('click', () => setUnits(b.dataset.unitChoice));
  if ($('link-part-woods'))
    $('link-part-woods').addEventListener('change', () => setPartWoodLink($('link-part-woods').checked));
  if ($('wood-mix-preset')) $('wood-mix-preset').addEventListener('click', () => applyWoodMix('preset'));
  if ($('wood-mix-reset')) $('wood-mix-reset').addEventListener('click', () => applyWoodMix('reset'));
  for (const b of all('[data-choice]')) b.addEventListener('click', () => change(b.dataset.choice, b.dataset.value));
  for (const b of all('[data-core-choice]')) b.addEventListener('click', () => selectCore(b.dataset.coreChoice));
  for (const b of all('[data-appearance-choice]'))
    b.addEventListener('click', () => setAppearance({ [b.dataset.appearanceChoice]: b.dataset.value }));
  for (const b of all('[data-set]')) b.addEventListener('click', () => change(b.dataset.set, Number(b.dataset.value)));
  for (const b of all('[data-logo]')) b.addEventListener('click', () => chooseLogo(b.dataset.logo));
  for (const b of all('[data-motrpac-display]'))
    b.addEventListener('click', () => setAppearance({ motrpacDisplay: b.dataset.motrpacDisplay }));
  for (const b of all('[data-concept]'))
    b.addEventListener('click', () => {
      prepareExternalEdit();
      const key = b.dataset.concept;
      state = {
        ...state,
        ...LogoModel.presets[key],
        concept: key,
        view: 'assembled',
        explode: 0,
        showFront: true,
        showBack: true,
        showMetal: true,
        showBase: true,
      };
      sync();
      rebuild(true);
      if (viewer) viewer.setCameraPreset('perspective');
      updateCamera('perspective');
    });
  for (const b of all('[data-view]')) b.addEventListener('click', () => setView(b.dataset.view));
  for (const b of all('[data-camera]'))
    b.addEventListener('click', () => {
      cancelDirectDrag();
      if (viewer) viewer.setCameraPreset(b.dataset.camera);
      updateCamera(b.dataset.camera);
    });
  $('fit-view').addEventListener('click', () => {
    cancelDirectDrag();
    if (viewer && scene) fitScene();
  });
  $('joint-view').addEventListener('click', () => {
    cancelDirectDrag();
    if (viewer) {
      const p = LogoModel.rpPlan(state).stems[0];
      viewer.setState({
        yaw: state.support === 'right' ? 0.48 : -0.48,
        pitch: 0.72,
        distance: Math.max(180, state.baseWidth * 1.6),
        target: [p.x * 0.4, state.baseWood + (state.matchBase ? state.baseWood : state.upperWood) * 0.4, 0],
        orthographic: false,
      });
      updateCamera('joint');
    }
  });
  $('explode').addEventListener('input', () => {
    cancelDirectDrag();
    state.explode = Number($('explode').value);
    if (!isInspection(state.view) && state.view !== 'metal') state.view = state.explode ? 'exploded' : 'assembled';
    sync();
    queue(true);
  });
  fabricationPanel = FabricationPanel.create({
    getState: () => state,
    getScene: () => scene,
    getShimSettings: () => ({ shimThicknessMm: appearance.shimThicknessMm, shimEnabled: appearance.shimEnabled }),
    prepare: prepareFabrication,
    captureWordmark: captureFabricationWordmark,
    sanitizeState: sanitize,
    onDownload: download,
    onSaveSetup: saveSetup,
    getEngravingMetrics: () => engravingMetrics,
    getAnalysisSettings: () => ({ densityOverrides: appearance.densityOverrides, pushPercent: appearance.pushPercent }),
    onApplyDesign: (next) => {
      prepareExternalEdit();
      state = sanitize(next);
      rebuild();
      sync();
    },
  });
  KerfCalibration.create({ element: $('fab-kerf-panel'), onDownload: download });
  if (bootSetup.fabrication) fabricationPanel.loadData(bootSetup.fabrication);
  $('make-svgs').addEventListener('click', () => fabricationPanel.open());
  $('save-setup').addEventListener('click', saveSetup);
  $('load-setup').addEventListener('click', () => $('setup-file').click());
  $('setup-file').addEventListener('change', async () => {
    const file = $('setup-file').files[0];
    if (!file) return;
    try {
      loadSetupObject(JSON.parse(await file.text()));
    } catch (e) {
      notify(e.message);
    } finally {
      $('setup-file').value = '';
    }
  });
  $('save-image').addEventListener('click', () => {
    if (!viewer) return;
    viewer.render();
    const source = /** @type {HTMLCanvasElement} */ ($('scene')),
      out = document.createElement('canvas');
    out.width = source.width;
    out.height = source.height;
    const ctx = out.getContext('2d');
    ctx.drawImage(source, 0, 0);
    if (balancePanel) balancePanel.drawToCanvas(ctx, out.width, out.height);
    out.toBlob((blob) => {
      if (blob) {
        download(blob, state.logo + '_' + state.view + '_study.png');
        notify('Image saved.');
      }
    }, 'image/png');
  });
  for (const id of ['translucency', 'translucency-value'])
    if ($(id))
      $(id).addEventListener(id === 'translucency' ? 'input' : 'change', () => {
        const value = numericInput($(id));
        setAppearance(value === null ? {} : { translucency: value });
      });
  if ($('exposure'))
    $('exposure').addEventListener('input', () => setAppearance({ exposure: Number($('exposure').value) / 100 }));
  if ($('exposure-value'))
    $('exposure-value').addEventListener('change', () => {
      const value = numericInput($('exposure-value'));
      setAppearance(value === null ? {} : { exposure: value / 100 });
    });
  if ($('ground')) $('ground').addEventListener('change', () => setAppearance({ ground: $('ground').checked }));
  if ($('auto-spin'))
    $('auto-spin').addEventListener('click', () => {
      if (!appearance.spin) setEditMode(false);
      setAppearance({ spin: !appearance.spin });
    });
  if ($('zoom-in'))
    $('zoom-in').addEventListener('click', () => {
      cancelDirectDrag();
      if (viewer) viewer.zoom(0.88);
    });
  if ($('zoom-out'))
    $('zoom-out').addEventListener('click', () => {
      cancelDirectDrag();
      if (viewer) viewer.zoom(1.14);
    });
  if ($('focus-view'))
    $('focus-view').addEventListener('click', () => {
      cancelDirectDrag();
      focusView = !focusView;
      document.body.classList.toggle('focus-view', focusView);
      const button = $('focus-view');
      button.setAttribute('aria-pressed', String(focusView));
      button.textContent = focusView ? 'Show panels' : 'Focus view';
      button.title = focusView ? 'Restore both sidebars' : 'Hide both sidebars';
      // Fit after the layout has changed; retain the chosen orbit and assembly view.
      requestAnimationFrame(() => {
        if (viewer) {
          viewer.resize();
          if (scene) fitScene();
          viewer.render();
        }
      });
    });
  function resetDefaults() {
    prepareExternalEdit();
    state = sanitize(initialState(state.logo));
    setAppearance({
      showBalance: true,
      showStability: false,
      showShims: true,
      shimThicknessMm: 0.05,
      shimEnabled: true,
      pushPercent: 100,
      pushAngle: 0,
      frictionEnabled: false,
      frictionCoefficient: 0.4,
      densityOverrides: {},
      motrpacDisplay: 'flat',
      referenceForceN: 1,
      reserveTarget: 2,
      reserveScope: 'weakest',
      optimizer: OptimizerPanel?.defaults || {},
      ...clone(bootSetup.appearance || {}),
      translucency: 0,
    });
    sync();
    rebuild(true);
    if (viewer) {
      if (isInspection(state.view)) {
        viewer.setCameraPreset('front');
        fitScene();
        updateCamera('front');
      } else if (bootSetup.camera && state.logo === 'rp') viewer.setState(bootSetup.camera);
      else setPresentationCamera('perspective');
    }
  }
  if ($('reset-dimensions')) $('reset-dimensions').addEventListener('click', resetDefaults);
  globalThis.LogoWorkshop = {
    submit,
    fabrication: fabricationPanel,
    resetDefaults,
    setView,
    setAppearance,
    getState: () => clone(state),
    getScene: () => scene,
    getLimits: () => limits(state),
    getAppearance: () => clone(appearance),
    getUnits: () => appearance.units,
    setUnits,
    formatDimension,
    selectCore,
    getSelectedCore: () => appearance.corePart,
    getBalance: () => clone(balancePanel?.getBalance() || null),
    getStability: () => clone(balancePanel?.getStability() || null),
    getGuidance: () => clone(balancePanel?.getGuidance() || null),
    getBalancePrimitives: () => balancePanel?.getPrimitives(),
    getBalanceReport: () => fullBalanceReport(),
    getShimPlan: () => clone(shimPanel?.getPlan() || null),
    getShimReport: () => shimPanel?.reportText(),
    getAnalysisPreview: () => analysisPanel?.getPreview(),
    optimizer: optimizerPanel,
    applyOptimizedProposal,
    getWarningFixes: () => clone(warningRecords()),
    applyWarningFix,
    undoWarningFix,
    setProportionalBaseDepth,
    apply: (raw) => {
      prepareExternalEdit();
      state = sanitize({ ...state, ...raw });
      sync();
      rebuild(true);
    },
    loadSetupObject,
    viewer,
    editor: directEditor,
    setEditMode,
  };
  rebuild(true);
  if (viewer) {
    if (isInspection(state.view)) {
      viewer.setCameraPreset('front');
      fitScene();
      updateCamera('front');
    } else if (bootSetup.camera) {
      viewer.setState(bootSetup.camera);
      fitScene();
    }
  }
})();
