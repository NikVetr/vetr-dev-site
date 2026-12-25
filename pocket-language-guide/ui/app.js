// Shared browser bootstrap: loaders, reader language, spec defaults, font CSS.
//
// The three pages differ in how much of this they need. The gallery reads only
// the registry and the pre-rendered packs, so it never pays for the solver, the
// corpus or a CJK font; the studio loads everything.

import { deliver, isNative } from './platform/shell.js';
import { askWorker } from './offline-worker.js';
import { parseTable } from '../core/csv.js';
import {
  hasContent, isSpoken,
} from '../core/pack.js';

import { makeSheetSpec } from '../core/sheet-spec.js';
export { accentFor } from '../core/sheet-spec.js';
export { isSpoken };
import { messagesReady, t } from './i18n.js';
import { readProfile } from './speaker-settings.js';
import * as store from './platform/store.js';

// The directory's guides live outside Wanderwart's offline and native bundles.
if (typeof window !== 'undefined' && location.pathname.startsWith('/pocket-language-guide/') && navigator.onLine && !isNative()) {
  void import(new URL('../tutorial.js', import.meta.url).href)
    .catch(error => console.warn('The online tutorial could not load.', error));
}

/**
 * **The typesetting engine is loaded on demand, not on import.**
 *
 * This module is the shared bootstrap: most of what it exports is small -- fetch a
 * file, read the reader's language, show a fatal error -- and every page imports it
 * for those. Three of its functions need the solver and the font registry, and
 * while they were named at the top of the file every importer paid for them.
 *
 * The bill was 969KB of `vendor/fontkit.esm.js`, reached by
 * `app.js -> core/sheet.js -> core/fonts.js -> fontkit`, plus `core/measure.js` and
 * eight files of `core/solve/`. The gallery fetched all of it before the reader had
 * touched anything -- two thirds of that page's JavaScript, on the landing page,
 * which is the one thing a phone on a bad connection has to get through first. Its
 * own header claimed the opposite, and `ui/lightbox.js` had already been written to
 * import the heavy modules lazily; a static edge in the same file defeated it.
 *
 * So the three heavy functions import what they need when they are called. Each was
 * already asynchronous or already returned a promise, so no caller changes, and the
 * memoised handles below mean the cost is paid once.
 */
const sheetModule = () => import('../core/sheet.js');
const fontsModule = () => import('../render/fonts.js');

const READER_KEY = 'plg.reader';

/**
 * A fetch that failed, carrying the status so `isMissingFile` in core/pack.js can
 * tell "this file does not exist" from "we could not get a file that does".
 */
class LoadError extends Error {
  /** @param {string} rel @param {number} status */
  constructor(rel, status) {
    super(`${rel}: HTTP ${status}`);
    this.name = 'LoadError';
    this.status = status;
  }
}

/** @param {string} rel */
async function nativeBytes(rel) {
  if (!isNative()) return null;
  const { nativeLanguagePacks } = await import('./platform/language-packs.js');
  const packs = await nativeLanguagePacks();
  if (!packs) throw new Error('Native language storage is unavailable');
  try { return await packs.readBytes(rel); }
  catch (error) {
    const required = /** @type {{code?:string,language?:string}} */ (error);
    if (required.code !== 'NATIVE_PACK_REQUIRED' || !required.language) throw error;
    const { requestLanguageDownload } = await import('./native-languages.js');
    await requestLanguageDownload(required.language);
    return packs.readBytes(rel);
  }
}

/** @param {string} rel */
async function readText(rel) {
  const bytes = await nativeBytes(rel);
  if (bytes) return new TextDecoder().decode(bytes);
  const res = await fetch(rel, { cache: 'no-cache' });
  if (!res.ok) throw new LoadError(rel, res.status);
  return res.text();
}

/** @type {Map<string,Promise<string>>} */
const sharedText = new Map();

/** Immutable bundled tables can be shared by independent consumers in a page.
 * Downloadable language files retain their native installation and integrity checks.
 * @param {string} rel */
export function loadText(rel) {
  if (!/^data\/(registry\/|concepts\/|i18n\/|boards\/|respell\/|native\.json$|coverage\.json$|fonts\/manifest\.json$|countries\/index\.json$)/.test(rel)) return readText(rel);
  let pending = sharedText.get(rel);
  if (!pending) {
    pending = readText(rel);
    sharedText.set(rel, pending);
    pending.catch(() => sharedText.delete(rel));
  }
  return pending;
}

/** @param {string} rel */
export async function loadBytes(rel) {
  const bytes = await nativeBytes(rel);
  if (bytes) return bytes;
  const res = await fetch(rel, { cache: 'no-cache' });
  if (!res.ok) throw new LoadError(rel, res.status);
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * The sheet context, built once per page.
 *
 * It loads the whole corpus and builds the font registry and the measurer, and
 * nothing in it depends on which pair is being drawn -- so the lightbox was paying
 * for all of that again on every language change, which is the most expensive
 * thing between a click and a card.
 * @type {Promise<Awaited<ReturnType<
 *   typeof import('../core/sheet.js').createSheetContext>>>|null}
 */
let context = null;

export function browserSheetContext() {
  // Still synchronous and still memoised: it returns the same promise it always
  // did, with the module fetch folded into the front of it.
  context ??= sheetModule().then(({ createSheetContext }) => createSheetContext({
    loadText, loadBytes,
  }));
  return context;
}

/**
 * The font manifest, likewise: `ensureFontCss` fetches it and so did every caller
 * that then needed it for rendering, which was two requests for one file.
 * @type {Promise<{faces:{stack:string,weight:number,italic:boolean,file:string}[]}>|null}
 */
let manifestOnce = null;
/** Downloaded font URLs live for this page, just like its loaded FontFace objects.
 * @type {Map<string,string>} */
const nativeFontUrls = new Map();

export function fontManifest() {
  manifestOnce ??= loadText('data/fonts/manifest.json').then(JSON.parse);
  return manifestOnce;
}

/**
 * The language registry together with how many rows each language actually has.
 * Pages need both: `status` says what we mean to do, coverage says what is on
 * file, and only the second one may decide what to offer.
 */
export async function loadLanguages() {
  // **`language-names.csv` is loaded here too, and it is worth the fetch.** The
  // gallery is built to load without the registries it does not need, and this is
  // the O(N^2) one -- but it is 29KB gzipped, an order of magnitude under the pack
  // index the same page already fetches, and it is the only place that knows what a
  // language is called in a locale ICU has never heard of. Without it the Klingon
  // and Quenya cards printed their English exonyms in all fifty interface
  // languages, `Intl.DisplayNames` having no answer and the fallback being English
  // by construction.
  // **Every page's first await, which is why the personal store is opened here.**
  // Inside the native shell `store.ready()` reads the durable store into memory so
  // that `readerLanguage` below -- and everything else that reads synchronously --
  // sees the reader's own settings rather than an empty one. It resolves instantly
  // on the web, where `localStorage` needs no opening.
  const [, languages, coverage, names] = await Promise.all([
    store.ready(),
    loadText('data/registry/languages.csv'),
    loadText('data/coverage.json'),
    loadText('data/registry/language-names.csv'),
  ]);
  return {
    languages: parseTable(languages, 'languages.csv'),
    coverage: JSON.parse(coverage),
    names: parseTable(names, 'language-names.csv'),
  };
}

/**
 * The reader's own language: a saved choice, else the best match from the
 * browser, else English. Only languages we can actually gloss into are offered --
 * a Spanish browser used to land on a target we have no Spanish rows for.
 * @param {Record<string,string>[]} languages
 * @param {{total:number, languages:Record<string,number>}} coverage
 */
export function readerLanguage(languages, coverage) {
  const usable = new Set(languages.filter((l) => hasContent(coverage, l.bcp47)).map((l) => l.bcp47));
  const saved = store.get(READER_KEY);
  if (saved && usable.has(saved)) return saved;
  for (const tag of navigator.languages ?? []) {
    if (usable.has(tag)) return tag;
    const base = tag.split('-')[0];
    const match = [...usable].find((code) => code === base || code.split('-')[0] === base);
    if (match) return match;
  }
  return usable.has('en') ? 'en' : [...usable][0];
}

/** @param {string} code */
export function setReaderLanguage(code) {
  store.set(READER_KEY, code);
}

/**
 * Inject `@font-face` rules for the stacks a pair needs, and wait for them.
 * Fonts are loaded up front rather than lazily because the solver has already
 * committed to advance widths measured from these exact files.
 * @param {Awaited<ReturnType<typeof browserSheetContext>>} ctx
 * @param {string} target @param {string} source
 * @param {import('../core/types.js').SheetSpec['typeface']} [typeface]
 * @param {boolean} [serifHeadings]
 */
export async function ensureFontCss(ctx, target, source, typeface = 'sans', serifHeadings = false) {
  const { stacksFor } = await sheetModule();
  return ensureFontStacks(stacksFor(ctx.corpus, target, source, typeface, serifHeadings));
}

/** @param {string[]} stacks */
export async function ensureFontStacks(stacks) {
  const [manifest, { familyFor, fontFaceCss }] = await Promise.all([fontManifest(), fontsModule()]);
  const id = `plg-fonts-${stacks.join('-')}`;
  if (!document.getElementById(id)) {
    const style = document.createElement('style');
    style.id = id;
    let css = fontFaceCss(manifest, stacks);
    if (isNative()) {
      for (const face of manifest.faces.filter((face) => stacks.includes(face.stack))) {
        const path = `data/fonts/${face.file}.woff2`;
        let url = nativeFontUrls.get(path);
        if (!url) {
          const bytes = await nativeBytes(path);
          if (!bytes) continue;
          url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'font/woff2' }));
          nativeFontUrls.set(path, url);
        }
        css = css.replace(`url("${path}")`, `url("${url}")`);
      }
    }
    style.textContent = css;
    document.head.append(style);
  }
  // The solver measured advances from the .ttf, so a .woff2 that fails to arrive
  // does not degrade the preview -- it makes it wrong, drawing in a fallback face
  // whose advances differ from the ones every box was sized against. The
  // pre-render path already refuses to continue here; so does this one now.
  const families = new Set(stacks.map(familyFor));
  const wanted = [...document.fonts].filter((f) => families.has(f.family.replace(/"/g, '')));
  const results = await Promise.allSettled(wanted.map((f) => f.load()));
  const failed = wanted
    .filter((_, i) => results[i].status === 'rejected')
    .map((f) => `${f.family} ${f.weight}${f.style === 'italic' ? ' italic' : ''}`);
  if (failed.length) {
    throw new Error(`these fonts could not be loaded, so the sheet would be `
      + `typeset in the wrong face: ${failed.join(', ')}`);
  }
  await document.fonts.ready;
  return manifest;
}

/** @param {Parameters<typeof makeSheetSpec>[0]} ctx @param {any} presets @param {Parameters<typeof makeSheetSpec>[2]} choice */
export function makeSpec(ctx, presets, choice) {
  return makeSheetSpec(ctx, presets, choice, readProfile());
}

/** @param {URLSearchParams} params @param {string} fallbackSource */
export function pairFromQuery(params, fallbackSource) {
  return {
    target: params.get('target') ?? 'zh-Hans',
    source: params.get('source') ?? fallbackSource,
    geometry: params.get('geometry') ?? undefined,
    paper: params.get('paper') ?? undefined,
    region: params.get('region') ?? undefined,
  };
}

/** Resolve once the browser has actually painted. */
export function afterPaint() {
  // A `setTimeout(0)` does not do this: macrotasks run before the next frame, so a
  // busy indicator set immediately before a long synchronous solve never reached
  // the screen -- measured as a full second with no repaint at all. Two frames:
  // one to run our callback, the next to guarantee the first one's paint landed.
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)));
  });
}

/**
 * Run a slow button action with the button visibly out of service. A 600dpi
 * six-face export takes seconds, and the only previous feedback was that nothing
 * appeared to happen.
 * @param {HTMLElement} button
 * @param {string} label            shown while it runs
 * @param {(onProgress:(done:number,total:number)=>void)=>Promise<void>} run
 */
export async function withBusy(button, label, run) {
  const target = /** @type {HTMLButtonElement} */ (button);
  const original = target.textContent;
  target.disabled = true;
  target.textContent = label;
  await afterPaint();
  try {
    await run((done, total) => { target.textContent = `${label} ${done}/${total}`; });
  } finally {
    target.disabled = false;
    target.textContent = original;
  }
}

/**
 * Trigger a download without leaving the page.
 *
 * On a device the file goes through the native share sheet (`deliver`), because an
 * anchor click in a WebView may do nothing; everywhere else, and on a device where
 * that path is not available, it is the browser's own download.
 * @param {Blob} blob @param {string} name
 */
export function download(blob, name) {
  deliver(blob, name).then((taken) => { if (!taken) browserDownload(blob, name); });
}

/** @param {Blob} blob @param {string} name */
function browserDownload(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  // Revoke on the next turn: Safari needs the element to have been clicked first.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Register the service worker. Failure is not fatal -- the app still works, it just
 * will not work offline -- so it is reported rather than thrown.
 */
export function registerOffline() {
  if (!('serviceWorker' in navigator)) return;
  // **Not in the native bundle.** A WebView serves from the application's own
  // container, so every file is already local and a worker would add a second cache
  // in front of them -- pure overhead, and a stale-shell bug waiting on an app that
  // updates through a store rather than over the network. `scripts/build_mobile.mjs`
  // overwrites `data/native.json` with `serviceWorker: false` and leaves `sw.js` out
  // of the bundle. The file ships on the web too, saying `true`, so this is a cached
  // hit rather than a 404 on every page load -- and so the two builds run identical
  // JavaScript rather than differing by a build-time substitution.
  loadText('data/native.json').then((text) => {
    if (JSON.parse(text).serviceWorker !== false) registerWorker();
  }).catch(() => registerWorker());
}

/** Fill the pair's rows and selected font faces on a first, uncontrolled visit.
 * Later visits cache reads as they happen.
 * @param {import('../core/sheet.js').SheetContext|null} ctx  null for quiz practice without fonts
 * @param {import('../core/types.js').SheetSpec} spec
 * @param {boolean} [serif] */
export function prepareSheetOffline(ctx, spec, serif = false) {
  if (isNative() || !navigator.serviceWorker) return;
  const controlled = Boolean(navigator.serviceWorker.controller);
  registerOffline();
  if (controlled) return;
  loadText('data/native.json').then(async marker => {
    if (!JSON.parse(marker).serviceWorker) return;
    const { target, source, typeface } = spec;
    const index = JSON.parse(await loadText('data/offline.json'));
    const files = new Set();
    if (ctx) {
      const { stacksFor } = await sheetModule();
      const stacks = stacksFor(ctx.corpus, target, source, typeface);
      if (serif) stacks.push(...stacksFor(ctx.corpus, target, source, 'serif'));
      for (const face of ctx.registry.filesFor(stacks)) {
        files.add(`data/fonts/${face}.ttf`);
        files.add(`data/fonts/${face}.woff2`);
      }
    }
    for (const code of [target, source]) {
      const pack = index.languages[code];
      for (const path of pack.files) files.add(path);
    }
    const result = await keepOffline([...files], true);
    if (!result.ok) throw new Error(result.failed.join(', '));
  }).catch(error => console.warn('[plg] could not save this card for offline use:', error));
}

/**
 * Whether it is safe to reload this page out from under the reader right now.
 *
 * The default is "no modal is open", which is true of every page here without any
 * of them having to say so: an open `<dialog>` is a half-finished thought — a phrase
 * being typed, a quiz being answered, an import being reviewed — and throwing it
 * away to install an update the reader did not ask for is a bad trade at any speed.
 * The conversation board replaces this with a stricter one, because it has a worse
 * case than a lost sentence.
 * @type {() => boolean}
 */
let idle = () => !document.querySelector('dialog[open]');
let updateWaiting = false;
let reloading = false;

/**
 * Hold page reloads until this page says it is between things.
 *
 * Called once, at bootstrap, by a page that knows something the default does not.
 * @param {() => boolean} isIdle
 */
export function deferUpdates(isIdle) {
  idle = isIdle;
}

/**
 * Install a waiting update if now is a good moment, otherwise keep waiting.
 *
 * Safe to call as often as you like; it does nothing unless a new worker has
 * actually taken over. Pages call it when they reach a resting state — the board
 * calls it from `paint`, and a closing dialog triggers it for everyone else.
 */
export function applyUpdateIfIdle() {
  // A running beacon is the busiest a page can be, whatever its own `idle` says:
  // it is not a state the board's machine knows about, so this is checked here for
  // every page rather than asked of each predicate.
  if (!updateWaiting || reloading || !idle() || document.querySelector('.beacon')) return;
  reloading = true;
  window.location.reload();
}

// `close` does not bubble, so this listens in the capture phase. Every modal in the
// app is a `<dialog>`, which makes this the one place that has to know about them.
// Guarded like `ui/platform/speech.js`'s: these modules are expected to survive being
// imported by a Node test, and an unguarded listener at module scope would make that
// import throw rather than the test fail on something it meant to check.
globalThis.document?.addEventListener('close', () => applyUpdateIfIdle(), true);
globalThis.document?.addEventListener('beacon-stop', () => applyUpdateIfIdle());

function registerWorker() {

  // **A deploy has to land on the first load, not the second.** The worker serves
  // cache-first and revalidates behind it, which is what makes the app instant and
  // offline -- and it means the page a returning reader is looking at was parsed
  // from the *previous* deploy's shell while the new worker installs underneath.
  // The new worker calls `skipWaiting` and `clients.claim()`, so it takes control of
  // this page immediately, but the HTML, CSS and modules already parsed are the old
  // ones. Without this the reader has to load the page twice to see a change, which
  // reads exactly like the change not having shipped.
  //
  // **But not while the reader is in the middle of something.** The reload used to
  // be unconditional, and the worst version of that is specific: the owner is
  // holding the phone out to a stranger with a full-screen sentence on it, a deploy
  // lands, and the sentence vanishes and the grid comes back. Second worst is a
  // half-typed phrase in the editor. So the reload waits for `idle`, and the page
  // that knows what "busy" means says so — an update that arrives a minute late has
  // cost nobody anything.
  //
  // Guarded on there having *been* a controller, because `controllerchange` also
  // fires the first time a worker takes charge of a page that had none -- reloading
  // then would reload every first visit.
  const had = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) return;
    updateWaiting = true;
    applyUpdateIfIdle();
  });

  navigator.serviceWorker.register('sw.js', { scope: './' })
    .catch((err) => console.warn('[plg] offline support unavailable:', err.message));
}

/**
 * Have the worker keep a list of URLs, and say whether it did.
 * @param {string[]} urls
 * @param {boolean} [onlyMissing] skip what is already kept, instead of refreshing it
 * @returns {Promise<{ok:boolean, failed:string[], total:number}>}
 */
export function keepOffline(urls, onlyMissing = false) {
  return askWorker({ type: 'cache-urls', urls, onlyMissing }, 'cache-urls-done');
}

/**
 * Have the worker let go of saved files -- these, or with `null` every one -- to give
 * the space back. The app itself, the shell, is never among them.
 * @param {string[]|null} urls
 * @returns {Promise<void>}
 */
export function forgetOffline(urls) {
  return askWorker({ type: 'forget-urls', urls }, 'forget-urls-done');
}

/**
 * Keep the rows a board is using, so the same pair opens with no connection.
 *
 * **The shell carries the concept bank and one pair's rows, and no more, on purpose:**
 * fifty-one languages of rows is some seven megabytes, which is not a thing to
 * download on hotel wifi before anyone has asked for anything. The consequence was
 * reported as a defect and is one -- offline, converse worked in Mandarin and in
 * nothing else, because Mandarin is the pair the shell ships with.
 *
 * Opening a board is the honest moment to fix that. It means there *is* a connection
 * right now, it names exactly which pair matters, and a board is the one screen in
 * this app written for the case where the connection is gone. A pack's rows are
 * 100-160KB, and usually only one of the two is fetched: the worker skips anything it
 * finds in the shell cache, which is where the reader's own side of most pairs already
 * is, and that is also what stops this shadowing a shipped file.
 *
 * No fonts and no solver: a board draws in the system stack and has never loaded
 * either.
 *
 * `variants` is named by the caller rather than guessed at, because the caller has
 * already fetched exactly those files: it is the languages that declare an axis about
 * who is speaking, which is 22 of 53. Asking for one that does not exist would have
 * the worker report a failed save, and leaving one out cost the German board its
 * offline visit -- `LoadError: data/lang/de/variants.csv: HTTP 504`.
 * `countries` likewise: the languages whose country names the page loaded, and `keys`
 * the ones whose key words it did.
 * @param {{groups:string[], target:string, source:string, variants?:string[], countries?:string[], keys?:string[]}} pair
 */
export function keepBoardOffline({ groups, target, source, variants = [], countries = [], keys = [] }) {
  // Native loaders already require a complete installed pack; there is no worker.
  if (isNative()) return Promise.resolve({ ok: true, failed: [], total: 0 });
  return keepOffline([
    ...groups.flatMap((group) => [
      `data/lang/${target}/${group}.csv`,
      `data/lang/${source}/${group}.csv`,
    ]),
    ...variants.map((code) => `data/lang/${code}/variants.csv`),
    ...countries.map((code) => `data/countries/${code}.csv`),
    ...keys.map((code) => `data/emphasis/${code}.csv`),
  ], true);
}

/** @param {unknown} err */
export function showFatal(err) {
  const message = err instanceof Error ? err.message : String(err);
  const box = document.createElement('div');
  box.className = 'container';
  box.style.padding = '1rem';
  const heading = document.createElement('h2');
  // A fatal can fire before a catalogue has loaded, and `t` falls back to the key
  // in that case. English is a better thing to show someone than `common.somethingWrong`.
  heading.textContent = messagesReady() ? t('common.somethingWrong') : 'Something went wrong';
  box.append(heading);
  const p = document.createElement('p');
  p.className = 'muted';
  p.textContent = message;
  box.append(p);
  document.body.prepend(box);
  throw err;
}

// Keep the typesetter off the gallery's initial loading path.
if (typeof window !== 'undefined') Object.assign(window, { Wanderwart: {
  async submit(/** @type {unknown} */ request) {
    const { generateSheet } = await import('../core/sheet-api.js');
    return generateSheet(await browserSheetContext(), request);
  },
} });
