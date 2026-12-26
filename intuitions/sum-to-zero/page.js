import { submit } from '../api.js';
import { installApi } from '../lib/page.js';
import { captionAnnouncer, controls, bindFigure, setField } from './controls.js';
import { compare, examples, matchScene } from './comparison.js';
import { escapeXml } from '../lib/plot.js';
import { ENTRY } from './compute.js';
import { models as oneModels } from './one.js';
import { fmt } from './figure.js';
import { lessons as one } from './one-lessons.js';
import { lessons as theory } from './theory-lessons.js';
import { lessons as computing } from './computing-lessons.js';
import { lessons as evidence } from './evidence-lessons.js';

/** @typedef {import('./lesson.js').Lesson} Lesson */
/** @typedef {ReturnType<import('./compute.js').resolveParams>} Params */

const sections = [
  { name: 'Means and contrasts', lessons: one },
  { name: 'Interactions', lessons: theory },
  { name: 'Checking recovery', lessons: computing.slice(0, 3) },
  { name: 'Sampling efficiency', lessons: computing.slice(3) },
  { name: 'Detecting effects', lessons: evidence.slice(0, 5) },
  { name: 'Applications', lessons: evidence.slice(5) },
];
const lessons = sections.flatMap(s => s.lessons);
const byId = new Map(lessons.map(lesson => [lesson.id, lesson]));
const core = [
  'sweep', 'ridge', 'contrasts', 'recover', 'school-fit', 'margins', 'row-split', 'tensor',
  'conditioning', 'sparse-cells', 'check-draw', 'benchmarks', 'calls', 'power', 'laboratory',
].map(id => byId.get(id));
const saved = new Map();
/** @type {Map<string, number>} */
const attempts = new Map();
const get = (/** @type {string} */ id) => document.getElementById(id);
const announce = captionAnnouncer(get('caption'));
const announceLarge = captionAnnouncer(get('enlarged-note'));
const guide = /** @type {HTMLDialogElement} */ (get('guide'));
const larger = /** @type {HTMLDialogElement} */ (get('larger'));
const search = /** @type {HTMLInputElement} */ (get('search'));
/** @param {Lesson} lesson @param {Lesson[]} sequence */
const number = (lesson, sequence) => String(sequence.indexOf(lesson) + 1).padStart(2, '0');
/** @param {string} hash */
const linkedLesson = hash => byId.get(hash.replace(/^#(core\/)?/, ''));
const here = () => linkedLesson(location.hash) || lessons[0];
const streamlined = () => location.hash.startsWith('#core/');
/** @param {Lesson} lesson */
const address = lesson => (streamlined() ? '#core/' : '#') + lesson.id;
/** @type {Lesson} */
let current;
/** @type {Params} */
let params;
/** @type {unknown} The draw or simulation currently displayed. */
let displayed;
/** @type {ReturnType<typeof examples>} */
let scenes;
const { min: firstStep, max: lastStep } = oneModels.ridge.controls.steps;
let timer = 0;

// Only authored lesson HTML and validated model outputs enter this formatter.
// Render locally to native MathML so equations also have accessible semantics.
/** @param {string} html */
function typeset(html) {
  return html.replace(/(\${1,2})([^$]+?)\1/g, (_, delimiter, tex) => {
    const block = delimiter === '$$';
    const rendered = /** @type {any} */ (window).katex.renderToString(tex.trim(), {
      output: 'mathml', displayMode: block, throwOnError: true, trust: false,
    });
    return block ? `<div class="formula">${rendered}</div>` : rendered;
  });
}

/** @param {Lesson} lesson */
function lessonLink(lesson, detailed = false) {
  const active = lesson === current ? ' aria-current="page"' : '';
  const sequence = !detailed && streamlined() ? core : lessons;
  const kind = core.includes(lesson) ? 'Core' : 'Extra';
  const label = sequence.includes(lesson) ? number(lesson, sequence) : '+';
  const done = attempts.get(lesson.id) === lesson.prediction.correct;
  const check = done ? '<span class="completed" aria-label="Answered correctly">✓</span>' : label;
  return `<a href="${address(lesson)}"${active}><span>${check}</span><span>${escapeXml(lesson.title)}
    ${detailed ? `<small>${kind} · ${escapeXml(lesson.source)}</small>` : ''}</span></a>`;
}

// Index the readings once. Equations in the source use TeX, while readers
// often paste a symbol or type the spoken name of a diagnostic.
/** @param {string} s */
function terms(s) {
  return s.toLowerCase().replace(/<[^>]+>/g, ' ')
    .replace(/\\(?:wide)?hat\s*\{?r\b|r̂|\br[\s-]*hat\b/g, ' rhat ')
    .replace(/\bnon[\s-]?cent(?:er|re)/g, 'noncenter')
    .replace(/τ/g, ' tau ').replace(/σ/g, ' sigma ').replace(/θ/g, ' theta ')
    .replace(/α/g, ' alpha ').replace(/β/g, ' beta ').replace(/μ/g, ' mu ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
const searchIndex = new Map(sections.flatMap(section => section.lessons.map(l => {
  const fields = [section.name, l.title, l.source, l.question, l.intro, l.body, l.brief, l.tryIt, ...l.check];
  return [l, ' ' + terms(fields.join(' ')) + ' '];
})));

// Find individual sections inside citations such as B.1–B.2 or Notes 2.6–2.8.
/** @param {Lesson} lesson @param {string} query */
function matches(lesson, query) {
  const section = /^(appendix |notes? )?([a-f1-5])(?:\.(\d+))?$/.exec(query);
  if (section) {
    const [, kind, prefix, part] = section;
    const papers = lesson.source.split(/ · (?=Paper )/);
    const source = kind ? papers.find(p => p.startsWith(kind === 'appendix ' ? 'Paper 1' : 'Paper 2')) : lesson.source;
    if (!source) return false;
    for (const [, group, start, end = start] of source.toLowerCase().matchAll(/\b([a-f1-5])\.(\d+)(?:–\1\.(\d+))?/g)) {
      if (prefix === group && (!part || (+start <= +part && +part <= +end))) return true;
    }
    return false;
  }
  const words = terms(query);
  // Keep partial topic names searchable, without matching Stan in standard.
  return searchIndex.get(lesson).includes(' ' + words + (words === 'stan' || words === 'ess' ? ' ' : ''));
}

function renderContents() {
  const query = search.value.toLowerCase().trim();
  get('contents').innerHTML = sections.map(section => {
    const hits = section.lessons.filter(lesson => matches(lesson, query));
    return hits.length ? `<h3>${section.name}</h3>${hits.map(l => lessonLink(l, true)).join('')}` : '';
  }).join('');
  get('empty').hidden = !!get('contents').childElementCount;
}

function versions() {
  const full = `Full<span> · ${lessons.length}</span>`, short = `Streamlined<span> · ${core.length}</span>`;
  const choices = streamlined()
    ? `<a class="route" href="#${current.id}">${full}</a><span aria-current="true">${short}</span>`
    : `<span aria-current="true">${full}</span><a class="route" href="#core/${current.id}">${short}</a>`;
  return `<span class="versions" role="group" aria-label="Reading version">${choices}</span>`;
}

function navigation() {
  // An extra lesson can be opened from search or a direct link. Place it between
  // its two nearest core lessons without renumbering the core route.
  const brief = streamlined();
  const sequence = brief ? lessons.filter(l => core.includes(l) || l === current) : lessons;
  const index = sequence.indexOf(current);
  const section = sections.find(s => s.lessons.includes(current));
  get('chapters').innerHTML = sections.map(s =>
    `<details ${s === section ? 'open' : ''}><summary>${s.name}</summary>
      ${s.lessons.filter(l => sequence.includes(l)).map(l => lessonLink(l)).join('')}</details>`).join('');
  const route = brief ? core : lessons;
  get('progress').style.setProperty('--position', ((route.indexOf(current) + 1) / route.length * 100) + '%');
  get('progress').hidden = !route.includes(current);
  get('counter').innerHTML = route.includes(current)
    ? `<span>${number(current, route)} / ${route.length}</span> ${brief ? 'Core route' : section.name}`
    : `<span>Extra</span> ${section.name}`;
  const previous = sequence[index - 1], next = sequence[index + 1];
  get('arrows').innerHTML = versions() + (previous ? `<a href="${address(previous)}" aria-label="Previous lesson" title="${escapeXml(previous.title)}">←</a>` : '') +
    (next ? `<a href="${address(next)}" aria-label="Next lesson" title="${escapeXml(next.title)}">→</a>` : '');
  get('adjacent').innerHTML = (previous ? `<a href="${address(previous)}"><small>← Previous</small>${escapeXml(previous.title)}</a>` : '') +
    (next ? `<a rel="next" href="${address(next)}"><small>Next →</small>${escapeXml(next.title)}</a>`
      : brief && current === core.at(-1) ? '<a href="#prism"><small>Full series</small>Explore the other applications →</a>'
      : `<a href="${address(lessons[0])}">Back to the first lesson ↑</a>`);
}

function explanation() {
  const html = streamlined() ? current.brief : current.body;
  get('reasoning').innerHTML = typeset(html);
  for (const link of get('reasoning').querySelectorAll('a[href^="#"]')) {
    const target = linkedLesson(link.getAttribute('href'));
    if (target) link.setAttribute('href', address(target));
  }
  if (streamlined()) {
    get('reasoning').insertAdjacentHTML('beforeend', `<a class="more" href="#${current.id}">Read the full explanation →</a>`);
  }
}

function reading() {
  document.title = current.title + ' · Sum-to-zero constraints · Statistical Intuitions';
  get('question').textContent = current.question;
  get('intro').innerHTML = typeset(current.intro);
  get('prompt').innerHTML = typeset(current.tryIt);
  scenes = examples(current);
  get('scenes').innerHTML = scenes.map((s, i) => `<button type="button" data-scene="${i}">${escapeXml(s.label)}</button>`).join('');
  get('playback').hidden = current.id !== 'ridge';
  explanation();
  get('source').textContent = current.source;
  get('challenge').innerHTML = typeset(current.check[0]);
  get('answer').querySelector('p').innerHTML = typeset(current.check[1]);
  get('answer').removeAttribute('open');
  get('answer').querySelector('summary').textContent = 'Show answer';
  const { options } = current.prediction;
  get('choices').innerHTML = options.map((label, i) => `<button type="button" data-choice="${i}">
    <span aria-hidden="true">${'ABC'[i]}</span>${escapeXml(label)}</button>`).join('');
  feedback();
}

function feedback() {
  const choice = attempts.get(current.id);
  const correct = choice === current.prediction.correct;
  for (const button of get('choices').querySelectorAll('button')) {
    const selected = Number(button.dataset.choice) === choice;
    button.setAttribute('aria-pressed', String(selected));
    button.classList.toggle('correct', selected && correct);
  }
  get('feedback').textContent = choice == null ? '' : correct ? 'Correct.' : 'Try again. ' + current.prediction.hint;
  get('feedback').classList.toggle('correct', correct);
}

get('choices').addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest('button');
  if (!button) return;
  const choice = Number(button.dataset.choice);
  attempts.set(current.id, choice);
  feedback();
  get('answer').toggleAttribute('open', choice === current.prediction.correct);
  navigation();
});

/** @param {unknown} result */
function updateFigure(result) {
  displayed = result;
  saved.set(current.id, params);
  const figure = current.figure(params, result);
  get('diagram').innerHTML = figure;
  if (larger.open) get('enlarged').innerHTML = figure;
  const gesture = typeof current.gesture === 'function' ? current.gesture(params, result) : current.gesture;
  get('gesture').textContent = gesture;
  const sum = current.sum?.(params, result);
  get('sum').hidden = !sum;
  if (sum) {
    const digits = current.id === 'sweep' ? 1 : 2;
    const [a, b, total] = sum.map(([, value]) => Number(value.toFixed(digits)));
    const equal = Math.abs(a + b - total) < 1e-9;
    get('sum').innerHTML = sum.map(([label, value], i) => {
      const prefix = i === 2 ? (equal ? '= ' : '≈ ') : i === 1 && b >= 0 ? '+ ' : '';
      return `<div><dt>${escapeXml(label)}</dt><dd>${prefix}${fmt(value, digits)}</dd></div>`;
    }).join('');
  }
  if (current.id === 'ridge') playLabel();
  caption(result);
}

/** @param {unknown} result */
function caption(result) {
  const chosen = matchScene(scenes, params);
  for (const button of get('scenes').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(Number(button.dataset.scene) === chosen));
  }
  const note = scenes[chosen]?.note;
  get('caption').innerHTML = (note ? `<strong class="observation">${escapeXml(note)}</strong>` : '')
    + typeset(current.caption(params, result, streamlined()));
  if (larger.open) get('enlarged-note').innerHTML = get('caption').innerHTML;
  announce(larger.open || !!timer);
  if (larger.open) announceLarge();
}

/** @param {string} key @param {number | string} value */
function change(key, value) {
  const response = submit({ entry: ENTRY, params: { ...params, [key]: value } });
  params = /** @type {Params} */ (response.params);
  updateFigure(response.result);
}

/** @param {Params} resolved @param {unknown} result */
function load(resolved, result) {
  pause();
  if (larger.open) larger.close();
  const comparison = /** @type {HTMLDialogElement} */ (get('comparison'));
  if (comparison.open) comparison.close();
  const lesson = byId.get(resolved.lesson);
  const moved = current && current !== lesson;
  params = resolved;
  if (current !== lesson) {
    current = lesson;
    if (here() !== current) history.replaceState(null, '', address(current));
    reading();
    navigation();
  }
  controls(get('controls'), get('issues'), params, change);
  updateFigure(result);
  if (moved) {
    get('question').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

const initial = submit({ entry: ENTRY, params: { lesson: here().id } });
load(/** @type {Params} */ (initial.params), initial.result);
const api = installApi({ entry: ENTRY, getParams: () => ({ ...params }), historyScope: () => current.id, load });
get('reset').addEventListener('click', () => api.submit({ entry: ENTRY, params: { lesson: current.id } }));
get('answer').addEventListener('toggle', () => {
  get('answer').querySelector('summary').textContent = get('answer').hasAttribute('open') ? 'Hide answer' : 'Show answer';
});
get('open-guide').addEventListener('click', () => {
  search.value = '';
  renderContents();
  guide.showModal();
  guide.scrollTop = 0;
});
search.addEventListener('input', renderContents);
get('scenes').addEventListener('click', event => {
  if (!(event.target instanceof HTMLButtonElement)) return;
  api.submit({ entry: ENTRY, params: scenes[Number(event.target.dataset.scene)].params });
});
get('compare').addEventListener('click', () => {
  pause();
  compare(current, params, choice => api.submit({ entry: ENTRY, params: choice }), typeset);
});
bindFigure(get('diagram'), get('controls'));
bindFigure(get('enlarged'), get('controls'));
get('diagram').addEventListener('click', event => {
  if (event.target instanceof Element && event.target.closest('svg') && !event.target.closest('[data-drag],[data-pick]')) {
    get('zoom').click();
  }
});
get('zoom').addEventListener('click', () => {
  pause();
  get('larger-title').textContent = current.title;
  get('enlarged').innerHTML = current.figure(params, displayed);
  get('enlarged-note').innerHTML = get('caption').innerHTML;
  larger.showModal();
  larger.scrollTop = 0;
});
larger.addEventListener('close', () => {
  get('enlarged').replaceChildren();
  get('enlarged-note').replaceChildren();
});

// Each animation frame is an actual leapfrog step. The step count is already
// a model input, so manual stepping, playback and the CLI share one trajectory.
function playLabel() {
  get('play').textContent = timer ? 'Pause' : params.steps === lastStep ? 'Replay path' : 'Play path';
  get('play').setAttribute('aria-pressed', String(Boolean(timer)));
  get('step').textContent = params.steps === lastStep ? 'Restart' : 'Step';
}
function pause() {
  if (!timer) return;
  clearTimeout(timer);
  timer = 0;
  playLabel();
  announce();
  get('param-steps-range').dispatchEvent(new Event('change', { bubbles: true }));
}
function advance() {
  setField(get('controls'), 'steps', params.steps === lastStep ? firstStep : Number(params.steps) + 1);
}
get('step').onclick = () => { pause(); advance(); };
get('play').onclick = () => {
  if (timer) return pause();
  const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 500 : 160;
  function tick() {
    advance();
    if (params.steps === lastStep) pause();
    else timer = window.setTimeout(tick, delay);
  }
  if (params.steps === lastStep) advance();
  timer = window.setTimeout(tick, delay);
  playLabel();
};
get('controls').addEventListener('change', () => { if (!timer) (larger.open ? announceLarge : announce)(); });
get('controls').addEventListener('input', e => { if (e.isTrusted) pause(); }, true);
get('diagram').addEventListener('pointerdown', pause);
get('open-guide').addEventListener('click', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

let focusReading = false;
document.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest('a[href^="#"]');
  if (link && linkedLesson(link.getAttribute('href')) && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    if (guide.open) guide.close();
    if (link.matches('#reasoning .more')) {
      focusReading = true;
      return;
    }
    if (linkedLesson(link.getAttribute('href')) === current) {
      get('question').focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }
});
window.addEventListener('hashchange', () => {
  pause();
  if (location.hash && !linkedLesson(location.hash)) return;
  const lesson = here().id;
  if (lesson !== current.id) api.submit({ entry: ENTRY, params: saved.get(lesson) || { lesson } });
  else {
    explanation();
    caption(displayed);
    navigation();
    if (focusReading) {
      get('reasoning').focus({ preventScroll: true });
      get('reasoning').scrollIntoView({ block: 'start' });
    }
  }
  focusReading = false;
});
