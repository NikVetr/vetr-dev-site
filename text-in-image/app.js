// The page: an image, a text and settings that build a request for the core's
// submit(), which runs in a worker (worker.js), and a view of its result.
// window.TextInImage exposes the same submit() to scripts and agents running
// in the page.

import { renderSvg } from './core/svg.js';
import { prepareText } from './core/layout.js';
import { DEFAULTS, TextInImageError, parseColor } from './core/request.js';
import { createHistory, bindHistoryShortcuts, bindFormHistory, captureForm, restoreForm } from '../shared/history.js';
import { createRunGuard } from '../shared/run-guard.js';

/**
 * @typedef {import('./core/index.js').Result} Result
 * @typedef {import('./core/request.js').Image} Image
 * @typedef {import('./core/request.js').Issue} Issue
 */

const EXAMPLE = { image: 'examples/alice-drink-me.png', text: 'examples/alice-chapter-1.txt' };

const byId = (/** @type {string} */ id) => /** @type {any} */ (document.getElementById(id));
const el = {
  imageFile: byId('image-file'), maxSide: byId('max-side'), imageInfo: byId('image-info'), text: byId('text'),
  loadExample: byId('load-example'), clear: byId('clear-inputs'), undo: byId('undo-replace'), redo: byId('redo'), charCount: byId('char-count'),
  quantizeOn: byId('quantize-on'), k: byId('k'), rotation: byId('rotation'), lineHeight: byId('line-height'),
  lineWidths: byId('line-widths'), nRounds: byId('n-rounds'), skipGaps: byId('skip-gaps'), wholeWords: byId('whole-words'), lineBreaks: byId('line-breaks'), justify: byId('justify'),
  ink: byId('ink'), background: byId('background'), contrastMode: byId('contrast-mode'), glow: byId('glow'), glowValue: byId('glow-value'), scale: byId('scale'), seed: byId('seed'),
  render: byId('render'), status: byId('status'), issues: byId('issues'),
  noResult: byId('no-result'), result: byId('result'), stale: byId('stale'), output: byId('output'),
  fitStatus: byId('fit-status'), stats: byId('stats'), palette: byId('palette'),
  exportSvg: byId('export-svg'), exportPng: byId('export-png'),
};

/** Page state: the decoded image, where it came from, and every setting (the form shows most of them). */
const state = {
  /** @type {Image | null} */ image: null,
  /** @type {{ blob: Blob, name: string } | null} */ source: null,
  /** @type {Record<string, any>} */ settings: { ...structuredClone(DEFAULTS), layout: { ...DEFAULTS.layout, wrap: 'word', preserve_line_breaks: false, n_rounds: 8 }, color: { ...DEFAULTS.color, background: '#ffffff' } },
  /** @type {Result | null} */ result: null,
  svg: '',
  svgUrl: '',
  /** What has changed since the result on view was rendered. @type {Set<'image' | 'text' | 'settings'>} */
  changed: new Set(),
  /** Whether the last render from the page failed, leaving an earlier result on view. */
  failed: false,
  /** @type {Pick<Issue, 'path' | 'message'>[]} */ issues: [],
};

let replacing = false;
let running = 0;
let revision = 0;
/** Renders: the latest one shows its result; edits made while it worked keep that result out of date. */
const renders = createRunGuard();
const imageLoads = createRunGuard();
let historyReady = false;
let historyBatch = 0;
const form = /** @type {HTMLElement} */ (document.querySelector('main'));

function showBusy() {
  const busy = replacing || running > 0;
  for (const button of [el.render, el.loadExample, el.clear]) button.disabled = busy;
  el.glow.disabled = busy;
  if (busy) document.documentElement.dataset.busy = 'true';
  else delete document.documentElement.dataset.busy;
}

// ---------- worker ----------

/** @type {Worker} */
let worker;
let nextId = 0;
/** @type {Map<number, { resolve: (v: { result: Result, svg: string }) => void, reject: (e: Error) => void }>} */
const pending = new Map();
function startWorker() {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (/** @type {MessageEvent} */ { data }) => {
    const job = pending.get(data.id);
    if (!job) return;
    pending.delete(data.id);
    if (data.error) job.reject(new TextInImageError(data.error.code, data.error.message, data.error.issues));
    else job.resolve(data);
  };
  worker.onerror = (/** @type {ErrorEvent} */ event) => {
    for (const job of pending.values()) job.reject(new Error(`the renderer failed: ${event.message}`));
    pending.clear();
  };
}
startWorker();
/** @param {unknown} request @param {string} background */
const runInWorker = (request, background) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  worker.postMessage({ id, request, background });
});

// ---------- images ----------

/**
 * Decodes an image (a Blob, or a URL to fetch) to RGBA pixels with the
 * browser's decoder, without colour-profile conversion, scaled down so its
 * longer side is at most maxSide.
 * @param {Blob | string} source
 * @param {number} [maxSide]
 * @returns {Promise<Image>}
 */
async function decodeImage(source, maxSide = Infinity) {
  const blob = typeof source === 'string' ? await (await fetch(source)).blob() : source;
  /** @type {ImageBitmapOptions} */
  const options = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
  let bitmap = await createImageBitmap(blob, options);
  const s = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  if (s < 1) {
    const resized = await createImageBitmap(blob, {
      ...options, resizeWidth: Math.max(1, Math.round(bitmap.width * s)), resizeHeight: Math.max(1, Math.round(bitmap.height * s)), resizeQuality: 'high',
    });
    bitmap.close();
    bitmap = resized;
  }
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  ctx.drawImage(bitmap, 0, 0);
  const image = { width: bitmap.width, height: bitmap.height, data: ctx.getImageData(0, 0, bitmap.width, bitmap.height).data };
  bitmap.close();
  return image;
}

/** @param {Blob} blob @param {string} name */
async function loadImage(blob, name) {
  const maxSide = el.maxSide.valueAsNumber;
  if (!(maxSide >= 16)) throw new Error('the longest image side must be at least 16 px');
  const load = imageLoads.start();
  const image = await decodeImage(blob, maxSide);
  if (!load.current) throw new Error('stopped');
  state.image = image;
  state.source = { blob, name };
  showImageInfo();
}

function showImageInfo() {
  if (!state.image) {
    el.imageInfo.textContent = 'No image loaded.';
    return;
  }
  const from = state.source ? `${state.source.name}, ` : 'given by the API, ';
  el.imageInfo.textContent = `${from}${state.image.width} × ${state.image.height} px`;
}

// ---------- request <-> page ----------

function readForm() {
  const s = state.settings;
  s.seed = el.seed.valueAsNumber;
  s.quantize = el.quantizeOn.checked ? { ...(s.quantize ?? DEFAULTS.quantize), k: el.k.valueAsNumber } : null;
  s.layout = {
    ...s.layout, rotation: el.rotation.valueAsNumber, line_height: el.lineHeight.valueAsNumber, line_widths: el.lineWidths.value,
    n_rounds: el.nRounds.valueAsNumber, skip_gaps: el.skipGaps.checked, wrap: el.wholeWords.checked ? 'word' : 'character', justify: el.justify.checked,
    preserve_line_breaks: el.lineBreaks.checked,
  };
  s.color = { ...s.color, ink_compensation: el.ink.checked, background: el.background.value };
  s.render = { ...s.render, scale: el.scale.valueAsNumber, contrast_outline: el.contrastMode.value === 'outline', contrast_adjust: el.contrastMode.value === 'adjust', glow: el.glow.valueAsNumber };
}

/** @param {Record<string, any>} s */
function writeForm(s) {
  el.seed.value = String(s.seed);
  el.quantizeOn.checked = s.quantize !== null;
  el.k.value = String((s.quantize ?? DEFAULTS.quantize).k);
  el.rotation.value = String(s.layout.rotation);
  el.lineHeight.value = String(s.layout.line_height);
  el.lineWidths.value = s.layout.line_widths;
  el.nRounds.value = String(s.layout.n_rounds);
  el.skipGaps.checked = s.layout.skip_gaps;
  el.wholeWords.checked = s.layout.wrap === 'word';
  el.lineBreaks.checked = s.layout.preserve_line_breaks;
  el.lineBreaks.disabled = !el.wholeWords.checked;
  el.justify.checked = s.layout.justify;
  el.ink.checked = s.color.ink_compensation;
  const rgb = parseColor(s.color.background) ?? [0, 0, 0];
  el.background.value = `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  el.scale.value = String(s.render.scale);
  el.contrastMode.value = s.render.contrast_adjust ? 'adjust' : s.render.contrast_outline ? 'outline' : 'none';
  el.glow.value = String(Number(s.render.glow));
  showGlowValue();
  el.k.disabled = !el.quantizeOn.checked;
}

/** The request the page's image, text and settings describe. */
function currentRequest() {
  readForm();
  return { image: state.image, text: el.text.value, ...structuredClone(state.settings) };
}

function showCharCount() {
  const n = prepareText(el.text.value, el.wholeWords.checked ? 'word' : 'character', el.lineBreaks.checked).length;
  el.charCount.textContent = `${n.toLocaleString('en-US')} characters`;
}

// ---------- running ----------

/**
 * Runs a request in the worker and shows its result. On success the page
 * takes the request's image, text and settings, unless they were edited while it
 * rendered: then the edits stay and the result is shown out of date. On failure
 * the page is unchanged. A newer run, Stop or Undo supersedes it.
 * @param {Record<string, any>} request
 * @param {{ fromApi: boolean }} how
 */
async function run(request, { fromApi }) {
  const job = renders.start();
  const statusBefore = el.status.textContent;
  running++;
  showBusy();
  el.status.textContent = 'Rendering…';
  try {
    const background = typeof request?.color?.background === 'string' ? request.color.background : 'black';
    const { result, svg } = await runInWorker(request, background);
    if (!job.current) throw new Error('stopped');
    const changed = /** @type {('image' | 'text' | 'settings')[]} */ (job.changed());
    if (!changed.length) {
      if (fromApi) {
        state.image = { ...request.image, data: Uint8ClampedArray.from(request.image.data) };
        state.source = null;
        el.text.value = Array.isArray(request.text) ? request.text.join(' ') : request.text;
        showImageInfo();
      }
      state.settings = structuredClone(result.settings);
      writeForm(state.settings);
      showCharCount();
    }
    showResult(result, svg);
    showIssues([]);
    // An API result whose inputs were not loaded matches none of the page's.
    state.changed = new Set(fromApi && changed.length ? ['image', 'text', 'settings'] : changed);
    state.failed = false;
    showStale();
    el.status.textContent = `Done in ${(Object.values(result.timings_ms).reduce((a, b) => a + b, 0) / 1000).toFixed(1)} s.`;
    checkpoint();
    return result;
  } catch (error) {
    if (!job.current) throw error;
    if (fromApi) {
      el.status.textContent = statusBefore;
    } else {
      el.status.textContent = 'Not rendered.';
      showIssues(error instanceof TextInImageError ? error.issues : [{ path: '', message: /** @type {Error} */ (error).message }]);
      state.failed = true;
      showStale();
    }
    throw error;
  } finally {
    running--;
    showBusy();
  }
}

async function renderFromPage() {
  try {
    await run(currentRequest(), { fromApi: false });
  } catch {
    // shown in the issues box
  }
}

// ---------- views ----------

/** The form field for each request path a problem can be reported on. */
const FIELDS = {
  image: el.imageFile, text: el.text, seed: el.seed, quantize: el.quantizeOn, 'quantize.k': el.k,
  'layout.rotation': el.rotation, 'layout.line_height': el.lineHeight, 'layout.line_widths': el.lineWidths,
  'layout.wrap': el.wholeWords, 'layout.preserve_line_breaks': el.lineBreaks, 'layout.n_rounds': el.nRounds, 'layout.skip_gaps': el.skipGaps, 'layout.justify': el.justify,
  'color.ink_compensation': el.ink, 'color.background': el.background, 'render.scale': el.scale, 'render.contrast_outline': el.contrastMode, 'render.contrast_adjust': el.contrastMode, 'render.glow': el.glow,
};

/** The field a request path belongs to: its own, or that of the nearest enclosing path. @param {string} path */
function fieldFor(path) {
  for (let p = path; p; p = p.replace(/(\.[^.[]*|\[\d+\])$/, '')) {
    if (p in FIELDS) return /** @type {HTMLInputElement} */ (FIELDS[/** @type {keyof typeof FIELDS} */ (p)]);
    if (!/[.[]/.test(p)) break;
  }
  return null;
}

/** A field's name as its label shows it, without the parenthetical hint. @param {HTMLInputElement} field */
function labelOf(field) {
  const label = /** @type {HTMLLabelElement} */ (field.labels?.[0]);
  const text = [...label.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join(' ');
  return text.replace(/\s*\(.*\)\s*$/, '').trim();
}

/** Lists the problems by the fields' labels, and marks those fields. @param {Pick<Issue, 'path' | 'message'>[]} issues */
function showIssues(issues) {
  state.issues = issues.map(issue => ({ ...issue }));
  for (const field of Object.values(FIELDS)) field.removeAttribute('aria-invalid');
  el.issues.hidden = issues.length === 0;
  el.issues.replaceChildren();
  if (!issues.length) return;
  const list = document.createElement('ul');
  for (const issue of issues) {
    const field = issue.path ? fieldFor(issue.path) : null;
    field?.setAttribute('aria-invalid', 'true');
    const details = field?.closest('details');
    if (details) details.open = true;
    const item = document.createElement('li');
    item.textContent = field ? `${labelOf(field)}: ${issue.message}` : issue.path ? `${issue.path}: ${issue.message}` : issue.message;
    list.append(item);
  }
  el.issues.append(list);
}

/** Says whether, and why, the result on view no longer matches the page. */
function showStale() {
  const parts = ['image', 'text', 'settings'].filter((part) => state.changed.has(/** @type {any} */ (part)));
  const what = parts.length ? `the ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]} changed since this was rendered` : '';
  const reason = state.failed
    ? `the last render failed (see the problems above)${what ? `, and ${what}` : ''}. This is the result before it.`
    : what && `${what}; press Render to update it.`;
  el.stale.hidden = !reason;
  el.stale.textContent = reason ? `Out of date: ${reason}` : '';
  el.result.toggleAttribute('data-stale', Boolean(reason));
}

/** @param {'image' | 'text' | 'settings'} part */
function markChanged(part) {
  renders.touch(part);
  state.changed.add(part);
  if (state.result) showStale();
}

/** @param {Result} result @param {string} svg */
function showResult(result, svg) {
  state.result = result;
  showDrawing(svg);
  el.noResult.hidden = true;
  el.result.hidden = false;

  // State the fit with counts and omit the duplicate core warning from the details below.
  const placed = result.glyphs.filter((g) => g.placed).length;
  const total = result.glyphs.length;
  const count = `${placed.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} characters placed`;
  el.fitStatus.className = placed === total ? 'fit ok' : 'fit short';
  el.fitStatus.textContent = placed === total ? `✓ ${count}.` : `⚠ ${count}; the rest is left out.`;
  const rows = [
    ['Letter size', `${result.font_size_px.toFixed(1)} px (cex ${result.cex.toFixed(3)})`],
    ['Lines', String(result.lines)],
    ['Output size', `${result.canvas.width} × ${result.canvas.height} px`],
    ...(result.palette ? [['Colour error (OKLab)', `mean ${result.palette.error.mean.toFixed(3)}, 99th percentile ${result.palette.error.p99.toFixed(3)}`]] : []),
    ['Size rounds', result.history.map((h) => `${(12 * h.cex).toFixed(2)} px ${h.fraction_placed === 1 ? '✓' : '✗'}`).join(', ')],
    ...result.warnings.filter((w) => !w.startsWith('text did not fit')).map((w) => ['Warning', `⚠ ${w}`]),
  ];
  el.stats.replaceChildren(...rows.map(([term, value]) => {
    const div = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = term;
    dd.textContent = value;
    div.append(dt, dd);
    return div;
  }));
  el.palette.replaceChildren(...(result.palette
    ? result.palette.colors.map((color, i) => {
      const item = document.createElement('li');
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.background = color;
      item.append(swatch, `${color} · ${(100 * /** @type {NonNullable<Result['palette']>} */ (result.palette).proportions[i]).toFixed(1)}%`);
      return item;
    })
    : [Object.assign(document.createElement('li'), { textContent: 'The image\'s own colours (no colour reduction).' })]));
}

/** Update just the drawing and exports, without rebuilding layout diagnostics.
 * @param {string} svg
 */
function showDrawing(svg) {
  state.svg = svg;
  if (state.svgUrl) URL.revokeObjectURL(state.svgUrl);
  state.svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  el.output.src = state.svgUrl;
}

function showGlowValue() {
  const strength = el.glow.valueAsNumber;
  const label = strength === 0 ? 'Off' : `${Math.round(strength * 100)}%`;
  el.glowValue.value = label;
  el.glow.setAttribute('aria-valuetext', label);
}

// The slider changes drawing only. Keep immutable saved results and other pending
// form edits; the normal form change event records one checkpoint per drag.
function updateGlow() {
  showGlowValue();
  const glow = el.glow.valueAsNumber;
  state.settings.render = { ...state.settings.render, glow };
  if (!state.result || running || replacing) return;
  state.result = { ...state.result, settings: { ...state.result.settings,
    render: { ...state.result.settings.render, glow } } };
  showDrawing(renderSvg(state.result, { background: state.result.settings.color.background }));
}

/** @returns {Promise<Blob>} */
async function pngBlob() {
  if (!state.result) throw new Error('nothing has been rendered yet');
  const result = state.result;
  const url = URL.createObjectURL(new Blob([state.svg], { type: 'image/svg+xml' }));
  const img = new Image();
  img.src = url;
  const canvas = document.createElement('canvas');
  canvas.width = result.canvas.width;
  canvas.height = result.canvas.height;
  try {
    await img.decode();
    /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).drawImage(img, 0, 0);
  } finally { URL.revokeObjectURL(url); }
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('the PNG could not be made'))), 'image/png'));
}

/** @param {Blob} blob @param {string} name */
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- events ----------

/** Share immutable image/result data; clone only small editable metadata. */
function snapshotWork() {
  readForm();
  return {
    image: state.image, source: state.source, text: el.text.value, maxSide: el.maxSide.value, form: captureForm(form),
    settings: structuredClone(state.settings), result: state.result, svg: state.svg,
    changed: new Set(state.changed), failed: state.failed, issues: state.issues.slice(), status: running ? 'Not rendered.' : el.status.textContent,
  };
}

async function loadExample() {
  const load = imageLoads.start();
  // Fetch and decode before changing any input, so a failed load leaves the work intact.
  const read = async (/** @type {string} */ url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load the example (HTTP ${response.status}).`);
    return response;
  };
  const [blob, text] = await Promise.all([
    read(EXAMPLE.image).then((r) => r.blob()),
    read(EXAMPLE.text).then((r) => r.text()),
  ]);
  const maxSide = el.maxSide.valueAsNumber;
  if (!(maxSide >= 16)) throw new Error('The longest image side must be at least 16 px.');
  const image = await decodeImage(blob, maxSide);
  if (!load.current) throw new Error('stopped');
  state.image = image;
  state.source = { blob, name: EXAMPLE.image.split('/').pop() ?? '' };
  el.imageFile.value = '';
  el.wholeWords.checked = true;
  el.lineBreaks.checked = false;
  el.lineBreaks.disabled = false;
  el.text.value = text;
  showCharCount();
  showImageInfo();
  for (const part of /** @type {const} */ (['image', 'text', 'settings'])) markChanged(part);
}

el.imageFile.addEventListener('change', async () => {
  const file = el.imageFile.files?.[0];
  if (!file) return;
  const version = revision;
  try {
    await loadImage(file, file.name);
    showIssues([]);
    markChanged('image');
    checkpoint();
  } catch (error) {
    if (version !== revision || /** @type {Error} */ (error).message === 'stopped') return;
    showIssues([{ path: 'image', message: `could not be read: ${/** @type {Error} */ (error).message}` }]);
  }
});
el.maxSide.addEventListener('change', async () => {
  if (!state.source) { checkpoint(); return; }
  const version = revision;
  try {
    await loadImage(state.source.blob, state.source.name);
    showIssues([]);
    markChanged('image');
    checkpoint();
  } catch (error) {
    if (version !== revision || /** @type {Error} */ (error).message === 'stopped') return;
    showIssues([{ path: 'image', message: /** @type {Error} */ (error).message }]);
  }
});
el.wholeWords.addEventListener('change', () => { el.lineBreaks.disabled = !el.wholeWords.checked; showCharCount(); });
el.lineBreaks.addEventListener('change', showCharCount);
el.quantizeOn.addEventListener('change', () => { el.k.disabled = !el.quantizeOn.checked; });
el.text.addEventListener('input', () => {
  showCharCount();
  markChanged('text');
});
el.glow.addEventListener('input', updateGlow);
byId('settings-card').addEventListener('input', (/** @type {Event} */ event) => {
  if (event.target !== el.glow) markChanged('settings');
});
el.render.addEventListener('click', renderFromPage);
el.loadExample.addEventListener('click', async () => {
  const version = revision;
  historyBatch++;
  replacing = true;
  showBusy();
  try {
    await loadExample();
    await renderFromPage();
  } catch (error) {
    if (version !== revision) return;
    showIssues([{ path: '', message: /** @type {Error} */ (error).message }]);
  } finally {
    if (version === revision) { historyBatch--; replacing = false; checkpoint(); }
    showBusy();
  }
});
el.clear.addEventListener('click', () => {
  imageLoads.cancel();
  if (!state.image && el.text.value === '') return;
  state.image = null;
  state.source = null;
  el.imageFile.value = '';
  el.text.value = '';
  showCharCount();
  showImageInfo();
  showIssues([]);
  state.failed = false;
  markChanged('image');
  markChanged('text');
  el.status.textContent = 'Image and text cleared.';
  checkpoint();
});
/** @param {ReturnType<typeof snapshotWork>} before */
function restoreWork(before) {
  revision++;
  renders.cancel();
  imageLoads.cancel();
  worker.terminate();
  for (const job of pending.values()) job.reject(new Error('stopped'));
  pending.clear();
  startWorker();
  replacing = false;
  historyBatch = 0;
  showBusy();
  Object.assign(state, { image: before.image, source: before.source, settings: structuredClone(before.settings), changed: new Set(before.changed), failed: before.failed });
  el.text.value = before.text;
  el.maxSide.value = before.maxSide;
  el.imageFile.value = '';
  writeForm(state.settings);
  restoreForm(form, before.form);
  showImageInfo();
  showCharCount();
  if (before.result) showResult(before.result, before.svg);
  else {
    if (state.svgUrl) URL.revokeObjectURL(state.svgUrl);
    state.result = null;
    state.svg = state.svgUrl = '';
    el.output.removeAttribute('src');
    el.result.hidden = true;
    el.noResult.hidden = false;
  }
  showIssues(before.issues);
  showStale();
  el.status.textContent = before.status;
}
const history = createHistory({ capture: snapshotWork, restore: restoreWork, limit: 20,
  equal: (a, b) => a.image === b.image && a.source === b.source && a.result === b.result && a.svg === b.svg && JSON.stringify(a.form) === JSON.stringify(b.form),
  onChange: (h) => { el.undo.disabled = !h.canUndo; el.redo.disabled = !h.canRedo; },
});
function checkpoint() { if (historyReady && !historyBatch) history.commit(); }
el.undo.addEventListener('click', () => history.undo());
el.redo.addEventListener('click', () => history.redo());
bindHistoryShortcuts(history, { filter: () => historyReady });
bindFormHistory(history, { root: form, filter: (field) => historyReady && field.id !== 'max-side' });
el.exportSvg.addEventListener('click', () => download(new Blob([state.svg], { type: 'image/svg+xml' }), 'text-in-image.svg'));
el.exportPng.addEventListener('click', async () => download(await pngBlob(), 'text-in-image.png'));

// ---------- API ----------

/** @type {any} */ (window).TextInImage = {
  /** Runs a request in the worker, shows it in the page and resolves to the result. Rejects with a TextInImageError and leaves the page unchanged when the request is invalid. @param {Record<string, any>} request */
  submit: (request) => run(request, { fromApi: true }),
  getRequest: currentRequest,
  getResult: () => state.result,
  exportSvgText: () => state.svg,
  exportPngBlob: pngBlob,
  decodeImage,
  undo: () => history.undo(), redo: () => history.redo(),
};

writeForm(state.settings);
await loadExample();
await renderFromPage();
historyReady = true;
history.reset();
document.documentElement.dataset.ready = 'true';
