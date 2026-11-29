// One-call assembly of everything a sheet needs.
//
// The browser, the pre-render script and the tests all need the same wiring --
// corpus, fonts, measurer, theme, join, solve -- so it lives here rather than
// being repeated at each entry point. The only environment-specific parts are the
// two loaders passed in.

import { createFontRegistry } from './fonts.js';
import { createMeasurer } from './measure.js';
import { loadCorpus, loadRespellRules } from './pack.js';
import { buildContent } from './content.js';
import { headBands, layout } from './solve/index.js';
import { isElven } from './elven-frame.js';

/**
 * @typedef {Object} SheetContext
 * @property {Awaited<ReturnType<typeof loadCorpus>>} corpus
 * @property {ReturnType<typeof createFontRegistry>} registry
 * @property {ReturnType<typeof createMeasurer>} measurer
 * @property {(id:string)=>Promise<any>} theme
 * @property {import('./pack.js').LoadText} loadText
 */

/**
 * @param {Object} io
 * @param {SheetContext['corpus']} [io.corpus] already loaded by the page hosting a worker
 * @param {import('./pack.js').LoadText} io.loadText
 * @param {(relPath:string)=>Promise<Uint8Array>} io.loadBytes
 * @returns {Promise<SheetContext>}
 */
export async function createSheetContext({ loadText, loadBytes, corpus: sharedCorpus }) {
  const corpus = sharedCorpus ?? await loadCorpus(loadText);
  const manifest = JSON.parse(await loadText('data/fonts/manifest.json'));
  const registry = createFontRegistry((file) => loadBytes(`data/fonts/${file}`), manifest);
  const measurer = createMeasurer(registry);
  /** @type {Map<string,any>} */ const themes = new Map();

  // A theme may name a `base` it inherits from, which is how the CVD-safe palette
  // is only a palette. It used to be a full copy of the reference theme with
  // different colours -- so every type size existed twice, and the first edit to
  // one of them left the two sheets set differently.
  /** @param {string} id @returns {Promise<any>} */
  const theme = async (id) => {
    if (!themes.has(id)) {
      const own = JSON.parse(await loadText(`data/themes/${id}.json`));
      themes.set(id, own.base ? { ...await theme(own.base), ...own } : own);
    }
    return themes.get(id);
  };

  return {
    corpus,
    registry,
    measurer,
    loadText,
    theme,
  };
}

/**
 * Font stacks a language pair needs, including the Latin one romanisation uses and
 * the serif variants if a serif sheet was asked for.
 * @param {SheetContext['corpus']} corpus @param {string} target @param {string} source
 * @param {import('./types.js').SheetSpec['typeface']} [typeface]
 * @param {boolean} [serifHeadings]
 */
export function stacksFor(corpus, target, source, typeface = 'sans', serifHeadings = false) {
  const of = (/** @type {string} */ code) => {
    const lang = corpus.languages[code];
    if (!lang) throw new Error(`unknown language ${code}`);
    const script = corpus.scripts[lang.script];
    // Named, because the unnamed version of this *was* a reader's whole error
    // message: `Cannot read properties of undefined (reading 'font_stack')`, with
    // nothing to say which row was missing or why. `validate_data.py` makes the
    // two files consistent in the repository, so when a browser disagrees the
    // cause is its own cache -- and the useful thing to print is the script.
    if (!script) throw new Error(`unknown script ${lang.script} for language ${code}`);
    return script.font_stack;
  };
  // latin-cond always travels with latin: the table templates ask for it.
  const base = [...new Set(['latin', 'latin-cond', of(target), of(source)])];
  const variants = typeface === 'sans' ? [] : base.map(stack => `${stack}-${typeface}`);
  return [...new Set([...base, ...variants, ...(serifHeadings ? [`${of(source)}-serif`] : [])])];
}

/**
 * Load the fonts a pair needs. Split from solving so the studio can show a
 * loading state, and so a gallery page never pays for a CJK face it will not use.
 * @param {SheetContext} ctx @param {string} target @param {string} source
 * @param {import('./types.js').SheetSpec['typeface']} [typeface]
 */
export async function loadFontsFor(ctx, target, source, typeface = 'sans') {
  const files = ctx.registry.filesFor(stacksFor(ctx.corpus, target, source, typeface));
  await ctx.registry.load(files.map((file) => {
    const parts = /^(.*)-(\d+)(i?)$/.exec(file);
    if (!parts) throw new Error(`unparsable face id ${file}`);
    return { stack: parts[1], weight: Number(parts[2]), italic: parts[3] === 'i' };
  }));
  return files;
}

/**
 * A theme with the reader's own colours laid over it.
 *
 * Colour is the section-coding mechanism here, so it is the one part of a theme
 * worth letting someone drive directly -- and it is also the only part that can be
 * changed without re-measuring anything, since a hue has no width. Everything else
 * in a theme is typography and stays where the theme put it.
 *
 * The cache in `ctx.theme` hands out one object per file, so this copies rather
 * than assigning into it.
 * @param {any} theme
 * @param {Record<string,string>} [colors]
 */
function withThemeColors(theme, colors) {
  if (!colors || !Object.keys(colors).length) return theme;
  const roles = { ...theme.colors.roles };
  const flat = { ...theme.colors };
  for (const [key, value] of Object.entries(colors)) {
    if (key.startsWith('roles.')) roles[key.slice(6)] = value;
    else flat[key] = value;
  }
  return { ...theme, colors: { ...flat, roles } };
}

/**
 * Join the corpus for a pair and solve the sheet. Returns the intermediate pieces
 * too, because the studio needs the same rows for its content tree and must not
 * re-derive them -- and because forgetting to load the fonts first is exactly the
 * kind of mistake a single entry point prevents. The rows themselves are
 * `buildContent`'s, which the quiz page calls alone.
 * @param {SheetContext} ctx
 * @param {import('./types.js').SheetSpec} spec
 * @param {import('./pack.js').SheetEdits} [edits]
 */
export async function buildSheet(ctx, spec, edits) {
  const { corpus, measurer, registry } = ctx;
  await loadFontsFor(ctx, spec.target, spec.source, spec.typeface ?? 'sans');
  if (isElven(spec)) await loadFontsFor(ctx, spec.target, spec.source, 'serif');
  const theme = withThemeColors(await ctx.theme(spec.themeId), spec.themeColors);
  const { emergencyLabels, ...content } = await buildContent(ctx, spec, edits);
  // The reader's key to the respelling column, written in the reader's own language
  // by whoever wrote their rule table. The slot's other half, the key to the
  // romanisation column, needs nothing here: it is keyed on the target, so it is
  // already in the corpus.
  //
  // Fetched on the slot alone and *not* on `fieldSet` as well, although the slot only
  // prints this half when the `respell` column is on. `headText` owns that rule and
  // stating it here too meant neither gate was load-bearing -- muting either one left
  // the tests green. Nor is the read worth being clever about: `generatedRespellings`
  // has already loaded this exact file on every solve, so this is a second parse of a
  // cached response rather than a round trip.
  // Either band, in either shape: the questionnaire puts the legend in the footer.
  const bands = headBands(spec);
  const wants = [bands.top, bands.bottom]
    .flatMap((band) => [band?.left, band?.center, band?.right])
    .flatMap((at) => (Array.isArray(at) ? at : [at]))
    .includes('legend');
  const legend = wants && ctx.corpus.respellRules.has(`${spec.source}__${spec.accent}`)
    ? (await loadRespellRules(ctx.loadText, spec.source, spec.accent)).legend
    : undefined;
  return {
    ...content,
    theme,
    plan: layout({
      blocks: content.blocks, theme, spec, corpus, measurer, registry,
      respellLegend: legend, emergencyLabels,
    }),
  };
}
