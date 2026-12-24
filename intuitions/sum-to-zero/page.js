import { submit } from '../api.js';
import { bindPair, installApi } from '../lib/page.js';
import { escapeXml } from '../lib/plot.js';
import { ENTRY, models } from './compute.js';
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
const get = (/** @type {string} */ id) => document.getElementById(id);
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
  return `<a href="${address(lesson)}"${active}><span>${label}</span><span>${escapeXml(lesson.title)}
    ${detailed ? `<small>${kind} · ${escapeXml(lesson.source)}</small>` : ''}</span></a>`;
}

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
  return [lesson.title, lesson.source, lesson.question, lesson.intro, lesson.body, lesson.brief]
    .some(s => s.replace(/<[^>]+>/g, ' ').toLowerCase().includes(query));
}

function renderContents() {
  const query = search.value.toLowerCase().trim();
  get('contents').innerHTML = sections.map(section => {
    const hits = section.lessons.filter(lesson => section.name.toLowerCase().includes(query) || matches(lesson, query));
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
  explanation();
  get('source').textContent = current.source;
  get('challenge').innerHTML = typeset(current.check[0]);
  get('answer').querySelector('p').innerHTML = typeset(current.check[1]);
  get('answer').removeAttribute('open');
  get('answer').querySelector('summary').textContent = 'Show answer';
}

/** @param {unknown} result */
function updateFigure(result) {
  displayed = result;
  saved.set(current.id, params);
  get('diagram').innerHTML = current.figure(params, result) +
    '<button id="zoom" type="button" aria-label="Enlarge figure" title="Enlarge figure"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" stroke="currentColor" fill="none" stroke-width="1.5"><path d="M2 6V2h4m4 0h4v4m0 4v4h-4m-4 0H2v-4"/></svg></button>';
  caption(result);
}

/** @param {unknown} result */
function caption(result) {
  get('caption').innerHTML = typeset(current.caption(params, result, streamlined()));
}

/** @param {string} key @param {number | string} value */
function change(key, value) {
  const response = submit({ entry: ENTRY, params: { ...params, [key]: value } });
  params = /** @type {Params} */ (response.params);
  updateFigure(response.result);
}

function controls() {
  const box = get('controls');
  box.replaceChildren();
  get('issues').hidden = true;
  for (const [key, spec] of Object.entries(models[current.id].controls)) {
    const field = document.createElement('div');
    field.className = 'control';
    const label = escapeXml(spec.label);
    const id = 'param-' + key;
    if ('options' in spec) {
      const options = Object.entries(spec.options);
      if (options.length === 2 && options.every(([, name]) => name.length <= 15)) {
        field.innerHTML = `<fieldset><legend>${label}</legend><div class="toggle">${options.map(([value, name]) =>
          `<label><input type="radio" name="${id}" value="${escapeXml(value)}" ${value === params[key] ? 'checked' : ''}>${escapeXml(name)}</label>`).join('')}</div></fieldset>`;
      } else {
        field.innerHTML = `<label for="${id}">${label}</label><select id="${id}">${options.map(([value, name]) =>
          `<option value="${escapeXml(value)}" ${value === params[key] ? 'selected' : ''}>${escapeXml(name)}</option>`).join('')}</select>`;
      }
      field.addEventListener('change', e => change(key, /** @type {HTMLInputElement} */ (e.target).value));
    } else {
      const limits = `min="${spec.min}" max="${spec.max}" value="${params[key]}"`;
      field.innerHTML = `<div class="control-head"><label for="${id}-number">${label}</label>
        <input type="number" id="${id}-number" ${limits} step="${spec.step === 1 ? 1 : 'any'}"></div>
        <input type="range" id="${id}-range" aria-label="${label}, slider" ${limits} step="${spec.step}">`;
      bindPair({ range: field.querySelector('input[type=range]'), number: field.querySelector('input[type=number]'),
        integer: spec.step === 1, decimals: 10, onInput: value => change(key, value) });
    }
    if (spec.hint) {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = spec.hint;
      field.append(hint);
    }
    box.append(field);
  }
}

/** @param {Params} resolved @param {unknown} result */
function load(resolved, result) {
  const lesson = byId.get(resolved.lesson);
  const moved = current && current !== lesson;
  params = resolved;
  if (current !== lesson) {
    current = lesson;
    if (here() !== current) history.replaceState(null, '', address(current));
    reading();
    navigation();
  }
  controls();
  updateFigure(result);
  if (moved) {
    get('question').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

get('controls').addEventListener('input', () => {
  const invalid = /** @type {HTMLInputElement} */ (get('controls').querySelector('[aria-invalid=true]'));
  get('issues').hidden = !invalid;
  if (invalid) get('issues').textContent = `${invalid.labels[0].textContent} needs ${invalid.step === '1' ? 'a whole number' : 'a value'} from ${invalid.min} to ${invalid.max}. The figure uses the last valid value.`;
});

const initial = submit({ entry: ENTRY, params: { lesson: here().id } });
load(/** @type {Params} */ (initial.params), initial.result);
const api = installApi({ entry: ENTRY, getParams: () => ({ ...params }), load });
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
get('diagram').addEventListener('click', () => {
  get('larger-title').textContent = current.title;
  get('enlarged').innerHTML = current.figure(params, displayed);
  larger.showModal();
});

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
