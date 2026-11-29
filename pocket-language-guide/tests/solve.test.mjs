import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createSheetContext, buildSheet, loadFontsFor } from '../core/sheet.js';
import {
  loadLanguage, loadRespellOverrides, buildBlocks, fillLanguageSlots, PRIORITY_STEPS,
} from '../core/pack.js';
import { buildAtoms } from '../core/solve/atoms.js';
import { breakColumns } from '../core/solve/columnbreak.js';
import { distribute } from '../core/solve/justify.js';
import { contentBox, COMFORT, LOOSE_FRACTION } from '../core/solve/index.js';
import { referenceSpec } from '../scripts/spec.mjs';
import { LOGO_SHAPES } from '../core/logo-shapes.js';

const ctx = await createSheetContext({
  loadText: (rel) => readFile(rel, 'utf8'),
  loadBytes: (rel) => readFile(rel),
});
const spec = await referenceSpec();
const box = contentBox(spec.geometry, spec.paper);

await loadFontsFor(ctx, spec.target, spec.source);
const theme = await ctx.theme(spec.themeId);
const targetRows = await loadLanguage(ctx.loadText, spec.target, ctx.corpus.groups);
const sourceRows = await loadLanguage(ctx.loadText, spec.source, ctx.corpus.groups);
// `buildSheet` fills `{target}` and `{source}` from the pair immediately after its
// own two `loadLanguage` calls, and this file *measures* the rows it loads -- so
// skipping it measures the seven language-slot cells at the wrong width. Measured on
// the default sheet: 26.6pt taller across the same 666 atoms, which is enough to fail
// the packing at the scale the plan itself settled on. The plan was right and the
// reconstruction was wrong, which is the same class of bug as `solve/weights.js`
// offering a row of the wrong height.
const pair = { target: spec.target, source: spec.source };
fillLanguageSlots(targetRows, {
  ...pair, locale: spec.target, names: ctx.corpus.languageNames[spec.target],
});
fillLanguageSlots(sourceRows, {
  ...pair, locale: spec.source, names: ctx.corpus.languageNames[spec.source],
});
const respell = await loadRespellOverrides(ctx.loadText, spec.target, spec.source, spec.accent);
const blocks = buildBlocks({ corpus: ctx.corpus, targetRows, sourceRows, respell, spec });
// The spec asks for auto faces, so the resolved count comes back on the plan.
const solved = (await buildSheet(ctx, spec)).plan;
const bins = solved.geometry.faces * solved.geometry.columns;
const atoms = buildAtoms({
  blocks, theme, spec: { ...spec, geometry: solved.geometry }, corpus: ctx.corpus,
  measurer: ctx.measurer, registry: ctx.registry, colWidth: box.colWidth,
  scale: solved.scale, withPaint: true,
});

test('content box reproduces the reference geometry', () => {
  // The reference sheet was printed borderless, with the margins in its own
  // preamble and nothing taken off for a printer's dead zone. That is what these
  // two numbers are: 1.662in columns and the full height between its margins.
  // Asserted against a zero-inset paper rather than whatever the app defaults to,
  // because the default is a safety decision -- it currently keeps 8.5pt clear of
  // the ET-8550's bordered edge -- and this test is about the geometry maths.
  const bare = { ...spec.paper, borderless: true, oversprayPct: 0, nonprintablePt: 0 };
  const reference = contentBox(spec.geometry, bare);
  assert.ok(Math.abs(reference.colWidth - 119.66) < 0.01, `colWidth ${reference.colWidth}`);
  assert.ok(Math.abs(reference.height - 347.76) < 0.01, `height ${reference.height}`);
});

test('the shipped default keeps clear of the printer edge', () => {
  // And the default the app actually renders insets by that dead zone, which is
  // the difference the gallery thumbnails used to get wrong.
  assert.equal(spec.paper.presetId, 'et8550-5x7-photo-bordered');
  assert.ok(spec.paper.nonprintablePt > 0, 'the bordered preset has a dead zone');
  assert.ok(box.height < 347.76, `height ${box.height} should be inset`);
});

test('no heading can be stranded: each is bound to the rows it introduces', () => {
  const headings = atoms.filter((a) => a.kind === 'heading');
  assert.equal(headings.length, blocks.filter((b) => b.kind === 'heading').length);
  atoms.forEach((atom, i) => {
    if (atom.kind !== 'heading' || !atoms[i + 1] || atoms[i + 1].kind === 'heading') return;
    assert.ok(atom.keepWithNext, `heading ${atom.sectionId} is not bound to its rows`);
  });
  // And the breaker honours the binding, so no column ends on a bound atom.
  for (const col of breakColumns(atoms, box.height, bins).columns) {
    const end = col.at(-1);
    if (end === undefined) continue;
    assert.ok(!atoms[end].keepWithNext,
      `column ends at atom ${end} in ${atoms[end].sectionId}, mid keep-with-next`);
  }
});

test('the rows opening a section sit at the same pitch as the rest of it', () => {
  // The binding above used to be a merge: a heading and its first two rows became
  // one atom, so the gaps between them were frozen at their natural size while
  // every later gap in the column stretched to flush the bottom. The first two
  // rows of every section printed measurably tighter than the rest, which is only
  // visible once the paint is placed -- a merge hides it from the atom list
  // entirely, which is why this test reads the finished plan.
  for (const face of solved.faces) {
    /** @type {Map<string, typeof face.hits>} */ const columns = new Map();
    for (const hit of face.hits) {
      if (!hit.conceptId) continue;
      const key = `${hit.x.toFixed(1)}\u0000${hit.sectionId}`;
      columns.set(key, (columns.get(key) ?? []).concat(hit));
    }
    for (const [key, run] of columns) {
      if (run.length < 3) continue;
      const gap = (/** @type {number} */ i) => run[i + 1].y - (run[i].y + run[i].h);
      assert.ok(Math.abs(gap(0) - gap(1)) < 0.6,
        `${key}: opening gap ${gap(0).toFixed(2)}pt against ${gap(1).toFixed(2)}pt`);
    }
  }
});

test('every atom fits a column, and each is placed exactly once', () => {
  const tooTall = atoms.filter((a) => a.height > box.height);
  assert.deepEqual(tooTall, []);
  const broken = breakColumns(atoms, box.height, bins);
  assert.equal(broken.failure, null);
  const placed = broken.columns.flat();
  assert.equal(placed.length, atoms.length);
  assert.ok(placed.every((v, i) => v === i), 'atom order was not preserved');
});

test('no column overflows its height', () => {
  const broken = breakColumns(atoms, box.height, bins);
  broken.columns.forEach((col, i) => {
    const used = col.reduce(
      (sum, k, n) => sum + atoms[k].height + (n ? atoms[k].gapBefore.natural : 0),
      0,
    );
    assert.ok(used <= box.height + 0.01, `column ${i} used ${used} of ${box.height}`);
  });
});

test('at the fitted scale, glue absorbs the slack in all but the last pair', async () => {
  // `split: 'adaptive'` because this is a claim about the *reference* sheet, whose
  // per-row divider search is what leaves the columns flush. The app defaults to a
  // shared divider, which is tidier and packs less densely.
  const { plan } = await buildSheet(ctx, { ...spec, scale: 0, split: 'adaptive' });
  const columns = plan.geometry.columns;
  // Faces come in pairs and the content does not divide evenly into them, so the
  // final pair carries whatever is left over. Every column before it must flush.
  const full = plan.looseness.slice(0, -2 * columns);
  const worst = Math.max(...full, 0);
  assert.ok(worst < 1, `worst unabsorbed slack outside the last pair ${worst.toFixed(2)}pt`);
  // And even there the shortfall stays a small fraction of a column, rather than
  // leaving a visibly empty one.
  const box = contentBox(plan.geometry, spec.paper);
  const tail = Math.max(...plan.looseness.slice(-2 * columns), 0);
  assert.ok(tail < box.height * 0.25, `last pair left ${tail.toFixed(1)}pt unabsorbed`);
});

test('a column too loose to flush is reported rather than quietly left ragged', async () => {
  // Deliberately under-fill, with an eighth of the sections. It was a quarter, and
  // before that a half; each time the sheet learned to absorb more slack the old
  // fraction stopped under-filling and this test started passing without ever
  // exercising the thing it is about. The guard below is what catches that.
  const sections = Object.fromEntries(
    ctx.corpus.sections.filter((_, i) => i % 8).map((s) => [s.section_id, false]),
  );
  const { plan } = await buildSheet(ctx, { ...spec, selection: { sections, items: {} } });
  // Judged against the engine's own threshold rather than a number of our own: a
  // point or two of residue is invisible, and the engine only speaks up past
  // LOOSE_FRACTION of a column. Excluding the trailing columns for the same
  // reason it does -- a sheet's content does not end on a column boundary, so the
  // last column with anything in it is short by nature and not a fault.
  const box = contentBox(plan.geometry, spec.paper);
  const lastUsed = plan.looseness.length - 1
    - [...plan.looseness].reverse().findIndex((r) => r < box.height - 1e-6);
  const loose = plan.looseness
    .filter((r, bin) => bin < lastUsed && r > box.height * LOOSE_FRACTION).length;
  assert.ok(loose > 0, 'this selection was supposed to under-fill');
  assert.ok(plan.warnings.some((w) => w.code === 'loose-columns'),
    `${loose} loose column(s) went unreported`);
});

test('a short column is brought to the foot by its rows, within a quarter of them', async () => {
  // The gap ceilings stay: an underfull column must not open into a ladder of
  // canyons. What they leave used to sit at the foot of the column, so columns ended
  // at different heights; with `flush` (the default) the rows take it, each up to a
  // quarter of its own height. Under-filled the same way as the loose-column test, so
  // there are short columns to bring down.
  const sections = Object.fromEntries(
    ctx.corpus.sections.filter((_, i) => i % 8).map((s) => [s.section_id, false]),
  );
  const under = { ...spec, selection: { sections, items: {} } };
  const flushed = (await buildSheet(ctx, under)).plan;
  const ragged = (await buildSheet(ctx, { ...under, flush: false })).plan;
  // The room is the same either way: dressing it does not make it smaller, and
  // "Balance columns" still has it to propose into.
  assert.deepEqual(flushed.looseness, ragged.looseness);

  const box = contentBox(flushed.geometry, spec.paper, flushed.bands);
  const foot = box.top + box.height;
  const cols = flushed.geometry.columns;
  /** Each column's hits on one face. @param {import('../core/types.js').Face} face @param {number} c */
  const column = (face, c) => face.hits.filter((h) => Math.abs(h.x - box.colX(c)) < 0.5);
  let brought = 0;
  ragged.looseness.forEach((room, bin) => {
    const face = Math.floor(bin / cols);
    const c = bin % cols;
    const items = column(ragged.faces[face], c).filter((h) => h.conceptId);
    const itemHeight = items.reduce((sum, h) => sum + h.h, 0);
    if (room < 0.5 || !items.length || room > itemHeight * 0.25) return;
    const bottom = Math.max(...column(flushed.faces[face], c).map((h) => h.y + h.h));
    assert.ok(Math.abs(foot - bottom) < 0.5,
      `column ${bin} ends ${(foot - bottom).toFixed(1)}pt above the foot with ${room.toFixed(1)}pt to share`);
    brought += 1;
  });
  assert.ok(brought > 0, 'this selection was supposed to leave columns short');
});

test('a note in a spaceless script wraps inside its own box', async () => {
  // A note is prose in the reader's language, and its break class was hardcoded
  // to 'space'. Japanese and Chinese have none, so the whole paragraph was a
  // single unbreakable run and painted straight past the right edge of its shaded
  // box. Nothing downstream re-measures a placed run, so it was invisible except
  // on the page -- three translators hit it and wrote around it by hand.
  const conceptId = 'numbers-money.number-and-classifier-notes';
  const pair = { ...spec, target: 'zh-Hans', source: 'ja' };
  const { plan } = await buildSheet(ctx, pair, {
    overrides: {
      [conceptId]: { values: { gloss: '\u6570\u306e\u4f5c\u308a\u65b9'.repeat(40) }, include: true },
    },
    extras: [],
  });
  const box = contentBox(plan.geometry, pair.paper);
  const pitch = box.colWidth + plan.geometry.columnGap;
  /** @param {import('../core/types.js').TextRun} run */
  const overshoot = (run) => {
    const parts = /^(.*)-(\d+)(i?)$/.exec(run.fontId);
    if (!parts) throw new Error(`unparsable face id ${run.fontId}`);
    const width = ctx.measurer.width(run.text, {
      stack: parts[1],
      weight: Number(parts[2]),
      italic: parts[3] === 'i',
      size: run.size,
      leading: run.size,
      dir: run.dir,
      wordBreak: 'space',
      slotAsRule: false,
    });
    const column = Math.round((run.x - box.left) / pitch);
    return run.x + width - (box.left + column * pitch + box.colWidth);
  };
  const runs = plan.faces.flatMap((f) => f.runs);
  assert.ok(runs.length, 'the sheet rendered nothing to check');
  const worst = Math.max(...runs.map(overshoot));
  assert.ok(worst < 0.01, `a run runs ${worst.toFixed(2)}pt past its column`);
});

test('a screen keeps its reserved bands clear of any ink', async () => {
  // A lock screen's operating system draws its clock over the top of the wallpaper
  // and its shortcuts over the bottom, so a sheet meant to be one has to keep those
  // bands empty. They go through the same `max()` as a printer's dead zone, because
  // they are the same thing -- area the sheet may not use -- which is what keeps the
  // breaker, the auto-fit and all three renderers ignorant of them.
  const phone = JSON.parse(await readFile('data/presets.json', 'utf8')).geometry['phone-1col'];
  assert.ok(phone?.screen, 'expected a screen preset to test');
  const reserve = { top: 0.3, bottom: 0.12 };
  const geometry = { ...phone, reserve };

  const box = contentBox(geometry, spec.paper);
  assert.ok(box.top >= geometry.pageH * reserve.top - 0.01, `top ${box.top}`);
  assert.ok(
    geometry.pageH - (box.top + box.height) >= geometry.pageH * reserve.bottom - 0.01,
    `bottom ${geometry.pageH - (box.top + box.height)}`,
  );

  // And it holds through a real solve, which is the claim that matters: no run, no
  // rule and no shaded row may enter either band.
  const { plan } = await buildSheet(ctx, {
    ...spec, geometry, autoFaces: true, scale: 0, priority: PRIORITY_STEPS.minimum,
  });
  assert.ok(plan.faces.length, 'the top priority step must still fit');
  const limitTop = geometry.pageH * reserve.top;
  const limitBottom = geometry.pageH * (1 - reserve.bottom);
  for (const face of plan.faces) {
    for (const r of face.rects) {
      assert.ok(r.y >= limitTop - 0.01, `a rule starts at ${r.y}, inside the top band`);
      assert.ok(r.y + r.h <= limitBottom + 0.01, `a rule ends at ${r.y + r.h}, inside the bottom band`);
    }
    for (const run of face.runs) {
      assert.ok(run.y > limitTop, `a baseline at ${run.y} is inside the top band`);
      assert.ok(run.y <= limitBottom + 0.01, `a baseline at ${run.y} is inside the bottom band`);
    }
  }
});

test('no field prints below its own script’s legibility floor', async () => {
  // `scripts.csv` sets 4.4pt for Latin and 5.4pt for Arabic, Devanagari and Thai.
  // The respelling column's theme size is 5.22pt, under three of those -- so the
  // interpolation toward the floor had nothing to travel toward and the floor was
  // silently not one. It only mattered once a respelling could reach a non-Latin
  // *reader*, which the generated column now makes possible.
  //
  // The respelling is injected rather than read, because no non-English reader has
  // one on disk yet: without that this test passes by having nothing to check,
  // which is the failure mode three other tests in this file have already had.
  const shown = /** @type {any} */ (['script', 'roman', 'gloss', 'respell', 'numeral']);
  /** @type {Record<string, number>} */ const checked = {};

  for (const [source, sample] of [['ar', 'كيتاب'], ['hi', 'किताب'], ['th', 'หนังสือ']]) {
    // A font stack serves several scripts with different floors -- `latin` draws
    // Latin, Cyrillic, Greek and, through the subsetter's PUA donor, Klingon pIqaD
    // and tengwar -- so a floor map keyed on the stack cannot say which floor a run
    // has to clear. One built from the whole registry silently kept whichever script
    // came last in `scripts.csv`, which is how a tengwar row's 5.4pt came to be
    // asserted against every 4.4pt Latin run on the sheet. Keyed on the scripts this
    // sheet can actually contain instead: the target's, this source's, and Latin,
    // which sets every romanisation and respelling whatever the target is.
    /** @type {Record<string, number>} */ const byStack = {};
    for (const iso of ['Latn', ctx.corpus.languages[spec.target].script,
      ctx.corpus.languages[source].script]) {
      const script = ctx.corpus.scripts[iso];
      byStack[script.font_stack] = Number(script.min_size_pt);
    }
    const { plan } = await buildSheet(
      ctx,
      { ...spec, source, fieldSet: shown, scale: 0 },
      {
        overrides: Object.fromEntries(Object.keys(ctx.corpus.concepts)
          .map((id) => [id, { values: { respell: sample }, include: true }])),
        extras: [],
      },
    );
    for (const run of plan.faces.flatMap((f) => f.runs)) {
      const stack = Object.keys(byStack).find((s) => run.fontId.startsWith(`${s}-`));
      if (!stack) continue;
      checked[stack] = Math.min(checked[stack] ?? Infinity, run.size);
      assert.ok(run.size >= byStack[stack] - 0.01,
        `a ${stack} run at ${run.size}pt is under its ${byStack[stack]}pt floor`);
    }
  }
  // And it really did see the three scripts whose floor is above the respelling's
  // nominal size, which is the whole point.
  for (const stack of ['arabic', 'deva', 'thai']) {
    assert.ok(stack in checked, `no ${stack} run was checked, so this proves nothing`);
  }
});

test('distribute respects per-gap ceilings and reports what it cannot place', () => {
  const gaps = [
    { natural: 0, stretch: 1, max: 3 },
    { natural: 0, stretch: 1, max: 3 },
  ];
  const easy = distribute(gaps, 4);
  assert.deepEqual(easy.extra, [2, 2]);
  assert.equal(easy.residual, 0);

  const capped = distribute(gaps, 10);
  assert.deepEqual(capped.extra, [3, 3]);
  assert.equal(capped.residual, 4);

  const weighted = distribute([{ natural: 0, stretch: 3, max: 99 }, { natural: 0, stretch: 1, max: 99 }], 8);
  assert.deepEqual(weighted.extra, [6, 2]);
});

test('solving twice gives byte-identical output', async () => {
  const a = await buildSheet(ctx, spec);
  const b = await buildSheet(ctx, spec);
  assert.equal(JSON.stringify(a.plan), JSON.stringify(b.plan));
});

test('a section\'s rows come in the reader\'s own order, where they have set one', () => {
  const id = 'social-basics';
  const rowsOf = (/** @type {typeof blocks} */ list, /** @type {(s:string)=>boolean} */ which) => list
    .filter((b) => b.kind === 'items' && which(b.sectionId)).flatMap((b) => (b.rows ?? []).map((r) => r.conceptId));
  const mine = (/** @type {string} */ s) => s === id;
  const reversed = rowsOf(blocks, mine).reverse();
  assert.ok(reversed.length > 3);
  const again = buildBlocks({
    corpus: ctx.corpus, targetRows, sourceRows, respell, spec: { ...spec, itemOrder: { [id]: reversed } },
  });
  assert.deepEqual(rowsOf(again, mine), reversed);
  const others = (/** @type {string} */ s) => s !== id;
  assert.deepEqual(rowsOf(again, others), rowsOf(blocks, others));
});

test('a section set two across halves its lines, and every row keeps its own hit box', () => {
  const id = 'numbers-money';
  const across = buildAtoms({
    blocks, theme, corpus: ctx.corpus, measurer: ctx.measurer, registry: ctx.registry,
    spec: { ...spec, geometry: solved.geometry, sectionFormats: { [id]: { across: 2 } } },
    colWidth: box.colWidth, scale: solved.scale, withPaint: true,
  });
  const items = (/** @type {typeof atoms} */ list, /** @type {boolean} */ mine) => list
    .filter((a) => a.kind === 'item' && (a.sectionId === id) === mine);
  const lines = blocks.filter((b) => b.kind === 'items' && b.sectionId === id)
    .reduce((n, b) => n + Math.ceil((b.rows ?? []).length / 2), 0);
  assert.ok(lines > 2, 'the reference sheet carries the numbers');
  assert.equal(items(across, true).length, lines);
  const hits = (/** @type {typeof atoms} */ list) => list.flatMap((a) => a.paint?.hits ?? []);
  assert.deepEqual(hits(items(across, true)).map((h) => h.conceptId),
    hits(items(atoms, true)).map((h) => h.conceptId));
  for (const hit of hits(items(across, true))) {
    assert.ok(hit.x >= 0 && hit.x + hit.w <= box.colWidth + 1e-6, `${hit.conceptId} leaves its column`);
  }
  // Every other section is set exactly as the card sets it.
  assert.deepEqual(items(across, false).map((a) => a.height), items(atoms, false).map((a) => a.height));
});

test('auto faces picks the fewest pairs that hold the content legibly', async () => {
  const { plan } = await buildSheet(ctx, spec);
  // Not a fixed number: the corpus grows, and the point of auto is that the count
  // follows the content. What must hold is that it is a whole number of
  // double-sided sheets, that it stopped as soon as the type was comfortable, and
  // that one pair fewer genuinely would not have done.
  assert.equal(plan.faces.length % 2, 0, 'a sheet is two faces, so the count must be even');
  assert.equal(plan.geometry.faces, plan.faces.length);
  assert.ok(plan.scale >= COMFORT, `settled at ${plan.scale}, below comfort`);
  assert.ok(plan.scale <= 1, `auto should not exceed nominal, got ${plan.scale}`);
  const tighter = await buildSheet(ctx, {
    ...spec, autoFaces: false, geometry: { ...spec.geometry, faces: plan.faces.length - 2 },
  });
  assert.ok(tighter.plan.faces.length === 0
      || tighter.plan.scale < COMFORT
      || tighter.plan.warnings.some((w) => w.severity === 'error'),
  `${plan.faces.length - 2} faces would have been comfortable at ${tighter.plan.scale}`);
  assert.deepEqual(plan.warnings.filter((w) => w.severity === 'error'), []);
});

test('auto-fit never inflates type past the theme\'s own sizes', async () => {
  // Above nominal it is not an improvement, and for a CJK target it wraps entries
  // that fit on one line at the designed size. Leftover room becomes glue instead.
  for (const [target, source] of [['en', 'ja'], ['en', 'zh-Hans'], ['zh-Hans', 'ja']]) {
    const { plan } = await buildSheet(ctx, { ...(await referenceSpec(target, source)), scale: 0 });
    assert.ok(plan.scale <= 1 + 1e-9, `${target} <- ${source} auto-fitted to ${plan.scale}`);
  }
  // An explicit request still gets bigger type than nominal.
  const big = await buildSheet(ctx, { ...spec, scale: 1.3 });
  assert.ok(big.plan.scale > 1, `explicit 1.3x gave ${big.plan.scale}`);
});

test('bigger type means more faces, not a broken sheet', async () => {
  const small = await buildSheet(ctx, { ...spec, scale: 0.9 });
  const large = await buildSheet(ctx, { ...spec, scale: 1.3 });
  assert.ok(large.plan.faces.length > small.plan.faces.length,
    `${large.plan.faces.length} should exceed ${small.plan.faces.length}`);
  for (const plan of [small.plan, large.plan]) {
    assert.deepEqual(plan.warnings.filter((w) => w.severity === 'error'), []);
    assert.equal(plan.faces.length % 2, 0);
  }
});

test('a fixed face count is honoured rather than overridden', async () => {
  // `autoFaces: false` is the pin; a number in the geometry alone is only the
  // anchor auto starts from, and this test used to assert on that instead -- so it
  // was really asserting where auto happened to land, and broke the moment the
  // default padding changed.
  const { plan } = await buildSheet(ctx, {
    ...spec, autoFaces: false, geometry: { ...spec.geometry, faces: 6 }, scale: 0,
  });
  assert.equal(plan.faces.length, 6);
  assert.deepEqual(plan.warnings.filter((w) => w.severity === 'error'), []);
});

test('a pinned face count fits its type to the room beside corner tabs', async () => {
  // The pinned search measured every column at the height a full-width band leaves,
  // while placement gives the columns a corner tab does not cover their line back --
  // so it settled on 0.50 where 0.55 already fitted.
  const faces = (await buildSheet(ctx, spec)).plan.faces.length;
  /** @type {import('../core/types.js').HeadBand} */
  const tab = { span: 'left', left: ['page'] };
  const pinned = { ...spec, autoFaces: false, scale: 0, geometry: { ...spec.geometry, faces }, head: tab, foot: tab };
  const errors = (/** @type {any} */ plan) => plan.warnings.filter((/** @type {any} */ w) => w.severity === 'error');
  const { plan } = await buildSheet(ctx, pinned);
  assert.deepEqual(errors(plan), []);
  const larger = (await buildSheet(ctx, { ...pinned, scale: Math.round(plan.scale * 100 + 1) / 100 })).plan;
  assert.ok(errors(larger).length > 0, `${plan.scale} was chosen, but one step larger fits too`);
});

test('a pinned face count with too little room is reported, not truncated', async () => {
  const cramped = {
    ...spec,
    autoFaces: false,
    geometry: { ...spec.geometry, faces: 2, columns: 2 },
    scale: 0,
  };
  const { plan } = await buildSheet(ctx, cramped);
  const codes = plan.warnings.map((w) => w.code);
  assert.ok(codes.some((c) => c.startsWith('no-fit')) || codes.includes('break-failed'),
    `expected a failure warning, got ${codes.join(', ')}`);
  const offered = plan.warnings.flatMap((w) => w.fixes ?? []);
  const fixes = offered.map((f) => f.label);
  assert.ok(fixes.length > 0, 'a failure should come with something to do about it');
  assert.ok(fixes.some((l) => /page count follow/.test(l)),
    `expected an auto-faces remedy, got ${fixes.join(' | ')}`);
  // The button is labelled from the catalogue by code, as a warning is.
  const english = JSON.parse(await readFile('data/i18n/en.json', 'utf8'));
  for (const f of offered) assert.ok(`fix.${f.code}` in english, `no catalogue entry for fix ${f.code}`);
});

test('auto reproduces the hand-built originals at their own spacing', async () => {
  // Both reference sheets settled on four faces by hand, typeset with almost no
  // padding -- consecutive rows held apart by a 0.22pt rule -- which is
  // `padding: 0`. Reproducing that is the acceptance criterion for the engine.
  //
  // The comparison has to be against the *original content*, not against whatever
  // the default sheet currently holds: the corpus went from 413 concepts to 755,
  // so the default legitimately needs six faces now, and asserting four on it
  // would only be measuring the corpus size. The reviewed rows are identifiable by
  // provenance, so the selection is narrowed to exactly the hand-built sheet: the two
  // references' own tags. "Anything no agent wrote" was the test once, and it let every
  // later coordinator batch -- board answers, about-me rows -- count as the original.
  for (const [target, source] of [['zh-Hans', 'en'], ['ja', 'en'], ['en', 'ja']]) {
    // `split: 'adaptive'` is part of what is being reproduced: the reference's own
    // 27-candidate per-row split search is why four faces are reachable at all, and
    // the app's shared-divider default needs six. That is measured in the divider
    // test below; here the point is that the engine can still hit the original.
    const spec0 = /** @type {import('../core/types.js').SheetSpec} */ ({
      ...(await referenceSpec(target, source)), scale: 0, padding: 0, split: 'adaptive',
    });
    const rows = await loadLanguage(ctx.loadText, target, ctx.corpus.groups);
    /** @type {Record<string, boolean>} */ const items = {};
    let original = 0;
    for (const [cid, row] of Object.entries(rows)) {
      const reviewed = /^(latex-reference|japanese-reviewed)/.test(row.provenance ?? '');
      if (reviewed) original += 1;
      else items[cid] = false;
    }
    assert.ok(original > 300, `${target}: only ${original} reviewed rows`);
    const selection = { sections: {}, items };

    // **Reaching four faces is the criterion; choosing four is a separate claim.**
    // This asserted `faces.length === 4` under auto, which conflated them, and the
    // baseline fix pulled them apart: aligning a row's headwords costs height, so
    // `ja <- en` now needs 0.420 to hold the original's content on four faces where
    // it needed 0.460 before, and `COMFORT` is 0.45. Auto therefore takes six and
    // gets full size, which is exactly the rule it is documented to follow.
    //
    // Four faces are still reachable, with every original row on them and nothing
    // below a legibility floor -- Japanese at 4.74pt against the original's own
    // 4.44pt, so this reproduction is if anything the more legible of the two. That
    // is what "at their own spacing" means, and it is what is asserted here.
    const pinned = await buildSheet(ctx, {
      ...spec0, selection, autoFaces: false, geometry: { ...spec0.geometry, faces: 4 },
    });
    assert.equal(pinned.plan.faces.length, 4, `${target} <- ${source} pinned`);
    assert.deepEqual(pinned.plan.warnings.filter((w) => w.severity === 'error'), [],
      `${target} <- ${source} should hold the original content on four faces`);
    const placed = pinned.plan.faces.reduce(
      (n, f) => n + f.hits.filter((h) => h.conceptId).length, 0,
    );
    assert.ok(placed > 300, `${target} <- ${source} placed only ${placed} of ${original}`);

    // And auto never does *worse* than the hand-built answer: it may spend a pair of
    // faces the original did not, but only to buy type size, never to shed content.
    const { plan } = await buildSheet(ctx, { ...spec0, selection });
    assert.ok(plan.faces.length >= 4, `${target} <- ${source} auto fell below four faces`);
    assert.deepEqual(plan.warnings.filter((w) => w.severity === 'error'), []);
    if (plan.faces.length > 4) {
      assert.ok(plan.scale > pinned.plan.scale,
        `${target} <- ${source} took ${plan.faces.length} faces without gaining type`);
    }
  }
});

test('asking for more padding costs paper, never legibility', async () => {
  // Given room to breathe, content that no longer fits takes another pair of faces
  // rather than shrinking the type toward its floor. That is the intended trade and
  // the whole reason padding is a control rather than a constant.
  const base = { ...(await referenceSpec('zh-Hans', 'en')), scale: 0 };
  const tight = (await buildSheet(ctx, { ...base, padding: 0 })).plan;
  const roomy = (await buildSheet(ctx, { ...base, padding: 3.6 })).plan;
  assert.ok(roomy.faces.length >= tight.faces.length,
    `padding should never buy fewer faces: ${tight.faces.length} -> ${roomy.faces.length}`);
  assert.ok(roomy.faces.length > tight.faces.length || roomy.scale <= tight.scale,
    'if the face count held, the type must have absorbed the padding');
  assert.ok(roomy.scale >= COMFORT,
    `type fell below comfort at ${roomy.scale} instead of taking paper`);
});

test('each field shrinks toward its own floor, not in lockstep', async () => {
  // The Japanese sheet only fits four faces because its Latin respellings go
  // smaller than its Japanese does -- which a single multiplier cannot express.
  const { plan } = await buildSheet(ctx, { ...(await referenceSpec('ja', 'en')), scale: 0 });
  const sizes = plan.faces.flatMap((f) => f.runs.map((r) => ({ font: r.fontId, size: r.size })));
  const latin = Math.min(...sizes.filter((s) => s.font.startsWith('latin')).map((s) => s.size));
  const japanese = Math.min(...sizes.filter((s) => s.font.startsWith('cjk')).map((s) => s.size));
  assert.ok(latin < japanese, `latin ${latin.toFixed(2)}pt should go below japanese ${japanese.toFixed(2)}pt`);
  assert.ok(latin >= 4.4 - 0.01, `latin ${latin.toFixed(2)}pt below its 4.4pt floor`);
  assert.ok(japanese >= 5.0 - 0.01, `japanese ${japanese.toFixed(2)}pt below its 5.0pt floor`);
});

test('a column with nothing to print says so, and stops once it is filled', async () => {
  // `ipa` is why this exists. The field toggle offers a column the corpus has never
  // held a value for -- 0 of 12,061 rows across all sixteen languages -- so
  // switching it on drew nothing and said nothing, which is the same symptom the
  // three fields that had no template cell at all used to have. The wiring is live:
  // the `entry` template has a cell for it and an imported value renders, so the
  // honest report is about the data, and it has to clear itself when the data
  // arrives.
  //
  // One section, so this measures a sheet rather than the whole corpus.
  /** @type {Record<string, boolean>} */ const only = {};
  for (const s of ctx.corpus.sections) only[s.section_id] = s.section_id === 'social-basics';
  const base = {
    ...(await referenceSpec('ja', 'en')),
    selection: { sections: only, items: {} },
  };
  const withIpa = {
    ...base,
    fieldSet: /** @type {import('../core/types.js').FieldId[]} */ ([...base.fieldSet, 'ipa']),
  };
  /** @param {import('../core/types.js').LayoutPlan} plan */
  const dead = (plan) => plan.warnings
    .filter((w) => w.code === 'empty-column').map((w) => w.params?.field);
  /** @param {import('../core/types.js').LayoutPlan} plan */
  const runs = (plan) => plan.faces.reduce((n, f) => n + f.runs.length, 0);

  const off = (await buildSheet(ctx, base)).plan;
  const on = (await buildSheet(ctx, withIpa)).plan;
  // The default columns all have content, and `numeral` -- which is the gloss cell
  // under another name and rides in the set unconditionally -- is never reported.
  assert.deepEqual(dead(off), []);
  // And `ipa` is not reported either, any more. This test asserted the opposite
  // until `scripts/build_ipa.py` filled the column, and its own comment predicted
  // that: the honest report is about the data, so it has to clear itself when the
  // data arrives. Switching the column on now adds runs rather than nothing.
  assert.deepEqual(dead(on), []);
  assert.ok(runs(on) > runs(off), `${runs(on)} runs with ipa against ${runs(off)} without`);

  // One value, in the shape `ui/io.js` imports one, and the column is alive.
  const ipa = 'koɲ.ɲi.tɕi.wa';
  const filled = await buildSheet(ctx, withIpa, {
    overrides: { 'social-basics.hello': { values: { ipa }, include: true } },
    extras: [],
  });
  assert.deepEqual(dead(filled.plan), []);
  // Reaches the page, possibly across two runs: a one-section sheet is sparse, so
  // the solver sets it large on one face, and at that size a thirteen-character IPA
  // token is wider than its cell and wraps -- which is a wrap, not a loss.
  assert.ok(filled.plan.faces.flatMap((f) => f.runs).map((r) => r.text).join('').includes(ipa),
    'an imported IPA value should reach the page');

  // And the warning firing at all, which is the half that actually matters.
  //
  // **Constructed, not found, and that is the point.** This assertion used to name a
  // pair whose reader had no respelling table -- `de <- tr`, then `de <- id`, then
  // `de <- hi` -- and it broke every time one of those tables landed, three times,
  // because the premise was a gap in the data rather than a property of the code.
  // Sixteen of the seventeen readers have a table now and the seventeenth is being
  // written, so there will shortly be no pair in the corpus that satisfies it and
  // repointing it a fourth time is not available.
  //
  // A sheet holding one custom item is the honest construction: an imported term
  // carries whatever fields the person typed, so a term with a script and a gloss and
  // no respelling is exactly the case the warning's own text answers -- "fill it in
  // with the CSV import, or switch the column off". It cannot expire, because nothing
  // about the corpus decides it.
  const one = /** @type {Record<string, boolean>} */ ({});
  for (const s of ctx.corpus.sections) one[s.section_id] = false;
  const noItems = /** @type {Record<string, boolean>} */ ({});
  for (const c of Object.values(ctx.corpus.concepts)) noItems[c.concept_id] = false;
  const custom = await buildSheet(ctx, {
    ...(await referenceSpec('ja', 'en')),
    selection: { sections: { ...one, 'social-basics': true }, items: noItems },
  }, {
    overrides: {},
    extras: [{
      conceptId: 'custom.no-respell',
      sectionId: 'social-basics',
      template: 'entry',
      weight: 1,
      values: { script: 'こんばんは', gloss: 'good evening' },
    }],
  });
  const texts = custom.plan.faces.flatMap((f) => f.runs).map((r) => r.text);
  // Concatenated for the Japanese, because a CJK run breaks between every character
  // -- `scripts.csv` gives Japanese `word_break: any`, so each kana is its own run by
  // the time it is drawn, while the English breaks at its spaces into whole words.
  assert.ok(texts.join('').includes('こんばんは'), 'the custom item should be the sheet');
  assert.ok(texts.includes('good') && texts.includes('evening'), 'with the gloss typed for it');
  // `roman` comes with it: Japanese declares a romanisation system, so the column is
  // applicable, and a typed term has no Hepburn either.
  assert.deepEqual(dead(custom.plan).sort(), ['respell', 'roman']);
});

test('an empty selection reports itself instead of measuring as NaN', async () => {
  /** @type {Record<string, boolean>} */ const off = {};
  for (const s of ctx.corpus.sections) off[s.section_id] = false;
  const { plan } = await buildSheet(ctx, {
    ...spec, selection: { ...spec.selection, sections: off },
  });
  assert.ok(plan.looseness.every(Number.isFinite), `looseness ${plan.looseness}`);
  assert.equal(plan.looseness.length, plan.geometry.faces * plan.geometry.columns);
  assert.ok(plan.warnings.some((w) => w.code === 'nothing-selected'));
});

/**
 * One phone face, pinned. `faces: 1` in the preset is the card's natural count --
 * a screen has no back -- and pinning it is what the claim below is about.
 */
const phoneGeometry = JSON.parse(await readFile('data/presets.json', 'utf8')).geometry['phone-1col'];

/** Concepts a set of blocks actually prints, merged rows counted individually. */
const printed = (/** @type {import('../core/types.js').Block[]} */ list) => new Set(
  list.flatMap((b) => (b.rows ?? []).flatMap((r) => [r.conceptId, ...(r.mergedFrom ?? [])])),
);

test('the top priority step fits one phone face in every language', async () => {
  // This is the whole claim the phone card makes: the highest-priority phrases fit
  // a single image, so a traveller can set them as a lock screen. It has to hold
  // for every language on file, not just the Latin ones -- Devanagari and Thai
  // carry a 1.35 and 1.40 leading factor and a 5.4pt floor where Latin has 4.4.
  //
  // The bar asserted is the comfort threshold rather than the legibility floor,
  // because the step was chosen to fit with room: every language currently settles
  // at nominal size, scale 1.00, which is what you want on something you glance at
  // in an emergency.
  const { coverage } = ctx.corpus;
  const langs = Object.keys(coverage.languages);
  assert.ok(langs.length >= 16, `only ${langs.length} languages have coverage`);
  // **The count of concepts is a claim about a complete pack, not about the
  // engine.** The minimum step is the top of the importance distribution, and a
  // language that covers a quarter of the bank has no top: four of the ten concepts
  // at or above 0.95 are `emergency-medical` phrases, which `validate_data.py`
  // refuses below confidence 2, so a pack with no fluent reviewer cannot have them
  // at all. Klingon prints five of the ten and Quenya three, and both are honest
  // numbers rather than gaps -- `data/coverage.json` is the place that says so.
  // Every assertion about the *layout* still runs for every language; only the
  // non-vacuousness guard is scoped to the packs that have a distribution to take
  // the top of. Without this line the suite fails the moment anyone adds a
  // legitimately partial language, which is a state `hasContent` and the gallery's
  // coverage label were both built to support.
  const complete = (/** @type {string} */ code) => (
    coverage.languages[code] >= coverage.total * 0.9);
  assert.ok(langs.filter(complete).length >= 16,
    `only ${langs.filter(complete).length} packs are complete`);
  for (const target of langs) {
    const base = await referenceSpec(target, target === 'en' ? 'es' : 'en');
    const { plan, blocks: kept } = await buildSheet(ctx, {
      ...base,
      geometry: { ...phoneGeometry },
      autoFaces: false,
      scale: 0,
      priority: PRIORITY_STEPS.minimum,
    });
    assert.equal(plan.faces.length, 1, `${target} needed ${plan.faces.length} phone faces`);
    assert.deepEqual(plan.warnings.filter((w) => w.severity === 'error'), [],
      `${target} did not fit one phone face`);
    assert.ok(plan.scale >= COMFORT,
      `${target} fitted one phone face only at ${plan.scale.toFixed(2)}, below comfort`);
    if (complete(target)) {
      assert.ok(printed(kept).size >= 8, `${target} kept only ${printed(kept).size} concepts`);
    } else {
      assert.ok(printed(kept).size >= 1, `${target} kept nothing at all`);
    }
  }

  // And it is the top of the distribution that fits, not merely a small number:
  // the next cut down -- 0.90, 35 concepts under 12 headings -- overflows one face
  // even with every field pushed to its script's floor. If this ever stops being
  // true the step should move, which is what the failure would be saying.
  const over = await buildSheet(ctx, {
    ...(await referenceSpec('zh-Hans', 'en')),
    geometry: { ...phoneGeometry },
    autoFaces: false,
    scale: 0,
    priority: 0.9,
  });
  assert.ok(over.plan.warnings.some((w) => w.severity === 'error'),
    'a step below 0.95 now fits one phone face; move the step rather than deleting this');
});

test('auto faces follows the card\'s own parity, so a screen can be one face', async () => {
  // Pairs are a fact about paper: a sheet has two sides. The phone card's natural
  // count is one, and auto steps in twos *from the anchor*, so it stays odd there
  // and stays even on paper.
  const phone = await buildSheet(ctx, {
    ...(await referenceSpec('zh-Hans', 'en')),
    geometry: { ...phoneGeometry },
    autoFaces: true,
    scale: 0,
    priority: PRIORITY_STEPS.minimum,
  });
  assert.equal(phone.plan.geometry.faces, 1, 'auto should not spend a second wallpaper');
  const paper = await buildSheet(ctx, { ...spec, priority: PRIORITY_STEPS.core });
  assert.equal(paper.plan.geometry.faces % 2, 0,
    `paper got ${paper.plan.geometry.faces} faces, which has a blank back`);

  // **Unless the card is sparse.** Forty-nine one-line rows of Morse covered a
  // quarter of the two faces parity allows, at a type size the theme caps at
  // nominal -- three parts paper in the gallery. Past `SPARSE`, the pair comes
  // down to one face, printed one-sided, and the type grows into it.
  const morse = await buildSheet(ctx, await referenceSpec('morse', 'en'));
  assert.equal(morse.plan.geometry.faces, 1, 'a sparse card is one-sided');
  assert.ok(morse.plan.scale > 1.5, `and set large: ${morse.plan.scale}`);
  assert.equal(morse.plan.faces[0].hits.filter((h) => h.conceptId).length, 49);
});

test('a screen takes faces one at a time, so a short card is not spread thin', async () => {
  // A screen has no back, and auto stepped in twos from its count of one: twenty-five
  // rows that needed a little more than one phone face came out as three, holding
  // eleven rows, nine and two. Two faces hold them at 0.91.
  const base = await referenceSpec('es', 'en');
  const presets = JSON.parse(await readFile('data/presets.json', 'utf8'));
  /** @type {Record<string,boolean>} */ const sections = {};
  /** @type {Record<string,boolean>} */ const items = {};
  let taken = 0;
  for (const section of ctx.corpus.sections) {
    const own = (ctx.corpus.conceptsByGroup[section.group] ?? [])
      .filter((c) => c.section_id === section.section_id);
    sections[section.section_id] = taken < 25 && own.length > 0;
    for (const c of own) items[c.concept_id] = sections[section.section_id] && taken++ < 25;
  }
  const { plan } = await buildSheet(ctx, {
    ...base, geometry: { ...presets.geometry['phone-19-5x9'] }, selection: { sections, items },
  });
  assert.equal(plan.faces.length, 2, `${plan.faces.length} wallpapers for a short card`);
  const rows = plan.faces.map((f) => f.hits.filter((h) => h.conceptId).length);
  const total = rows.reduce((a, b) => a + b, 0);
  for (const n of rows) assert.ok(n >= total / 3, `a face holds ${n} of ${total} rows`);
  assert.ok(plan.scale >= COMFORT, `and reads at ${plan.scale}`);
});

test('a priority step nests, and never leaves a heading over nothing', async () => {
  // Sections are not uniform: `emergency-medical` is dense with high-importance
  // rows and `hike` has none above 0.8, so a global threshold empties whole
  // sections. A heading whose rows have all gone must go with them.
  const steps = [PRIORITY_STEPS.all, PRIORITY_STEPS.wide, PRIORITY_STEPS.core,
    PRIORITY_STEPS.essential, PRIORITY_STEPS.minimum];
  /** @type {Set<string>[]} */ const sets = [];
  for (const priority of steps) {
    const kept = buildBlocks({
      corpus: ctx.corpus, targetRows, sourceRows, respell, spec: { ...spec, priority },
    });
    for (const [i, block] of kept.entries()) {
      if (block.kind !== 'heading') continue;
      const under = kept.slice(i + 1).findIndex((b) => b.kind === 'heading');
      const body = kept.slice(i + 1, under < 0 ? undefined : i + 1 + under);
      assert.ok(body.some((b) => b.rows?.length || b.kind === 'note'),
        `at ${priority} the ${block.sectionId} heading prints over nothing`);
      assert.ok(body.every((b) => b.sectionId === block.sectionId),
        `at ${priority} a ${block.sectionId} heading introduces another section`);
    }
    sets.push(printed(kept));
  }
  // Each step is a subset of the one below it, so tightening priority only ever
  // takes phrases away -- an importance floor is nested by construction, and the
  // cluster-decayed score in solve/weights.js would not be.
  for (let i = 1; i < sets.length; i += 1) {
    assert.ok(sets[i].size < sets[i - 1].size,
      `step ${steps[i]} kept ${sets[i].size}, no fewer than ${sets[i - 1].size}`);
    for (const id of sets[i]) {
      assert.ok(sets[i - 1].has(id), `${id} survives ${steps[i]} but not ${steps[i - 1]}`);
    }
  }
});

test('the essential step keeps the everyday basics and fills one sheet', async () => {
  // Reported as "way too restrictive" when it was the ten-phrase lock-screen set,
  // which is `minimum` now. What a traveller cannot do without has to survive it --
  // and together, which is what the four rescored concepts are for: `no` with `yes`,
  // `excuse me` with `thank you`, `how much`, `she` with `he` -- and so does the whole
  // number line, which a floor between its digits would cut in half.
  const kept = printed(buildBlocks({
    corpus: ctx.corpus, targetRows, sourceRows, respell,
    spec: { ...spec, priority: PRIORITY_STEPS.essential },
  }));
  const basics = ['social-basics.thank-you', 'social-basics.excuse-me-sorry',
    'quick-responses.yes-right', 'quick-responses.no-not', 'question-words.how-much-many',
    'pronouns-verbs.he-him', 'pronouns-verbs.she-her', 'emergency-medical.help'];
  const digits = Object.entries(ctx.corpus.concepts)
    .filter(([, c]) => c.cluster_id === 'numbers-money.misc' && Number(c.importance) >= 0.85)
    .map(([id]) => id);
  assert.equal(digits.length, 11, `0 to 9, with liǎng: got ${digits.join(' ')}`);
  for (const id of [...basics, ...digits]) assert.ok(kept.has(id), `the essential step lost ${id}`);
  // One sheet -- two faces of the reference card -- at nominal type.
  const { plan } = await buildSheet(ctx, { ...spec, autoFaces: true, scale: 0, priority: PRIORITY_STEPS.essential });
  assert.equal(plan.faces.length, 2, `the essential step took ${plan.faces.length} faces`);
  assert.ok(plan.scale >= 0.99, `at ${plan.scale.toFixed(2)} of nominal`);
});

test('an item ticked by hand outranks the priority floor', async () => {
  // Otherwise the content tree's checkbox is a silent no-op on a trimmed sheet:
  // it states an intent the sheet then ignores, which is precisely the failure the
  // `applies_to` filter used to cause in the balance solver.
  const low = 'shopping.how-much-is-this';
  assert.ok(Number(ctx.corpus.concepts[low].importance) < PRIORITY_STEPS.core,
    `${low} is no longer below the core step; pick another sample`);
  const trimmed = { ...spec, priority: PRIORITY_STEPS.core };
  assert.ok(!printed(buildBlocks({
    corpus: ctx.corpus, targetRows, sourceRows, respell, spec: trimmed,
  })).has(low));
  assert.ok(printed(buildBlocks({
    corpus: ctx.corpus,
    targetRows,
    sourceRows,
    respell,
    spec: { ...trimmed, selection: { ...trimmed.selection, items: { [low]: true } } },
  })).has(low));
});

test('a column with no neighbour centres what the glue could not absorb', async () => {
  // Slack the glue refuses -- opening it further would make a canyon -- is left
  // over, and it has to go somewhere. Against a neighbour it belongs at the
  // bottom: a short column whose first row no longer lines up with the column
  // beside it looks like a mistake rather than like whitespace. Alone it has
  // nothing to line up with.
  //
  // The phone wallpaper is why this matters. At the `minimum` priority step the
  // content is a single face and ends about a fifth of the way early, so 71pt sat
  // under the last row -- between a band reserved for the clock above it and one
  // reserved for widgets below, which made the sheet look cut off.
  //
  // Asked with `flush: false`, because flush columns -- the default since -- give
  // most of that leftover to the rows themselves, each up to a quarter of its own
  // height, and what is centred is only what they could not take. Both are pinned.
  const presets = JSON.parse(await readFile('data/presets.json', 'utf8'));
  const phone = {
    ...(await referenceSpec('zh-Hans', 'en')),
    geometry: { ...presets.geometry['phone-1col'] },
    priority: PRIORITY_STEPS.minimum,
    autoFaces: true,
  };
  const box = contentBox(phone.geometry, phone.paper);
  /** Room above the first row's words and below the last's. @param {boolean} flush */
  const margins = async (flush) => {
    const built = await buildSheet(ctx, { ...phone, flush });
    assert.equal(built.plan.faces.length, 1, 'the minimum step is one wallpaper');
    const ys = built.plan.faces[0].runs.map((r) => r.y);
    return { above: Math.min(...ys) - box.top, below: box.top + box.height - Math.max(...ys) };
  };
  const ragged = await margins(false);
  assert.ok(ragged.above > 20, `expected the block to sit off the top, ${ragged.above.toFixed(0)}pt`);
  assert.ok(Math.abs(ragged.above - ragged.below) < 12,
    `expected the leftover split evenly, ${ragged.above.toFixed(0)}pt above and ${ragged.below.toFixed(0)}pt below`);
  const flush = await margins(true);
  assert.ok(flush.above < ragged.above - 10, `the rows should take most of it, ${flush.above.toFixed(0)}pt left above`);
  assert.ok(Math.abs(flush.above - flush.below) < 12,
    `and what they leave is still split evenly, ${flush.above.toFixed(0)}pt above and ${flush.below.toFixed(0)}pt below`);

  // And the multi-column card is untouched, because there its columns must agree.
  const card = await referenceSpec('zh-Hans', 'en');
  const paper = await buildSheet(ctx, card);
  const cardBox = contentBox(card.geometry, card.paper);
  const firsts = paper.plan.faces[0].runs.map((r) => r.y);
  assert.ok(Math.min(...firsts) - cardBox.top < 8,
    'the reference card still starts its columns at the top of the box');
});

test('the divider is solved once per section unless asked for per row', async () => {
  // Per-row solving lets a long phrase borrow width from a short gloss, and it
  // buys real type size. It also moves the divider between an entry's two halves
  // from row to row inside one section, which is what a reader looking at a
  // section notices -- so the tidier behaviour is a setting.
  //
  // The tidier behaviour *is* the default, and the cost is known rather than
  // hidden: it takes the hand-built Japanese sheet from four faces to six, so the
  // acceptance test above asks for `adaptive` explicitly to keep pinning the
  // original. There is no middle -- sharing the divider except where a row would
  // gain a line recovers 0.50 against 0.50, because the compromise width is itself
  // the cost.
  //
  // Compared at one face count, because that is where the divider's cost is type
  // size and nothing else. Under auto it can also be paper, by way of `COMFORT`
  // rather than the divider: `es <- en` sets its even divider at 0.44 in the eight
  // faces per-row needs, just under the squeeze line, so auto prints it at 0.77 in
  // ten.
  const base = await referenceSpec('es', 'en');
  const perRow = await buildSheet(ctx, { ...base, split: 'adaptive' });
  const even = await buildSheet(ctx, {
    ...base, autoFaces: false, geometry: { ...base.geometry, faces: perRow.plan.faces.length },
  });
  assert.ok(!even.plan.warnings.some((w) => w.code.startsWith('no-fit')),
    'the trade is type size at a fixed face count, not more faces');
  assert.ok(perRow.plan.scale > even.plan.scale + 0.05,
    `per-row should afford visibly more type, got ${perRow.plan.scale} against ${even.plan.scale}`);
});

test('mixed is the default and leaves a reference table as a table', async () => {
  // The setting was already being disobeyed with no way to say so: a reference
  // table is one line of four columns whose point is that its rows line up, so it
  // keeps its own grid whatever is chosen. `mixed` says that rather than implying
  // "One per line" applies to the number tables too.
  const base = await referenceSpec('zh-Hans', 'en');
  assert.equal(base.arrangement, 'mixed');
  const stacked = await buildSheet(ctx, { ...base, arrangement: 'stacked' });
  const mixed = await buildSheet(ctx, base);
  // The number table's rows are four cells on one line in both.
  const wide = (/** @type {import('../core/types.js').LayoutPlan} */ plan) => plan.faces
    .flatMap((f) => f.runs).filter((r) => /^\d+$/.test(r.text)).length;
  assert.ok(wide(mixed.plan) > 0, 'the numerals are on the sheet');
  assert.equal(wide(stacked.plan), wide(mixed.plan),
    'a numeral table has the same cells whatever the arrangement');
});

test('a running head takes its band from the margin, not from the columns', async () => {
  // There was no page furniture at all: no folio, no running head, nothing naming
  // the pair on the paper. The band comes out of `contentBox`, which is the same
  // seam a printer's dead zone and a lock screen's clock go through -- so the
  // breaker, the fit search and all three renderers need no knowledge of it.
  const base = await referenceSpec('zh-Hans', 'en');
  const plain = await buildSheet(ctx, { ...base, head: { at: 'none' } });
  const footed = await buildSheet(ctx, {
    ...base,
    head: { at: 'bottom', left: ['region'], center: ['pair'], right: ['page'] },
  });
  assert.equal(footed.plan.faces.length, plain.plan.faces.length,
    'a line of furniture should not cost a face');

  const runs = footed.plan.faces[0].runs;
  const lowest = Math.max(...runs.map((r) => r.y));
  const foot = runs.filter((r) => Math.abs(r.y - lowest) < 0.5).sort((a, b) => a.x - b.x);
  const said = foot.map((r) => r.text).join('');
  assert.match(said, /police/, 'the region supplies its own emergency line');
  assert.match(said, /Chinese/, 'the middle names the pair');
  assert.match(said, /1 \/ \d+/, 'and the folio counts the faces');

  // The emergency *number* is emphasised and the words around it are not. It is the
  // one thing on the card somebody reads in a hurry, and 5.2pt muted grey is not
  // where you put a number that has to be found.
  const emphasised = foot.filter((r) => r.bold);
  assert.ok(emphasised.length >= 2, 'the emergency line should break out its numbers');
  assert.ok(emphasised.every((r) => /^[\d\s/-]+$/.test(r.text)),
    `only digits take emphasis, got ${emphasised.map((r) => r.text).join('|')}`);
  assert.ok(foot.some((r) => /police/.test(r.text) && !r.bold), 'but not the service word');
  // The folio starts with a digit and is *not* emphasised: emphasis marks the thing
  // a stranger has to find, and a page number is not that.
  assert.ok(foot.some((r) => /^1 \/ \d+$/.test(r.text) && !r.bold));

  // Three positions: outer corners at the edges, and the middle in the middle.
  const box = contentBox(base.geometry, base.paper);
  const mid = box.left + box.width / 2;
  assert.ok(foot[0].x < box.left + box.width * 0.2, 'the region opens at the left edge');
  assert.ok(foot[foot.length - 1].x > mid, 'the folio sits in the right corner');
  assert.ok(foot.some((r) => /Chinese/.test(r.text) && Math.abs(r.x - mid) < box.width * 0.3),
    'and the pair is near the centre line');
});

test('a head position takes several slots, joined with a bullet', async () => {
  // One slot per position was the shape at first, chosen from a `<select>`, so a
  // folio and the pair could not both print and the middle of the band was
  // unreachable. A position is a list now, and the solver joins it.
  const base = await referenceSpec('zh-Hans', 'en');
  const { plan } = await buildSheet(ctx, {
    ...base, head: { at: 'top', left: ['pair', 'page'] },
  });
  const runs = plan.faces[0].runs;
  const highest = Math.min(...runs.map((r) => r.y));
  const band = runs.filter((r) => Math.abs(r.y - highest) < 0.5).sort((a, b) => a.x - b.x);
  const said = band.map((r) => r.text).join('');
  assert.match(said, /Chinese/);
  assert.match(said, /1 \/ \d+/);
  assert.match(said, /\u2022/, 'joined with a bullet');
  // A bare slot is still accepted, so a spec saved before this keeps working.
  const old = await buildSheet(ctx, {
    ...base, head: /** @type {any} */ ({ at: 'top', left: 'page' }),
  });
  const first = old.plan.faces[0].runs;
  const top = Math.min(...first.map((r) => r.y));
  assert.match(first.filter((r) => Math.abs(r.y - top) < 0.5).map((r) => r.text).join(''),
    /1 \/ \d+/, 'a scalar slot reads as a list of one');
});

test('the legend slot keys the columns that are on, and only those', async () => {
  // Two halves in one slot, because the two columns it explains are keyed
  // differently: the respelling is written for the reader and lives in their rule
  // table, the marks in the romanisation belong to the target and live in the
  // registry. Selecting them by `fieldSet` is what repairs the defect this grew out
  // of -- the slot printed the respelling key whether or not the respelling column
  // was shown, so a reader who answered "I can read the script" in the quiz got a key
  // for a column that was not on their card and none for the column that was.
  //
  // `zh-Hans <- hi` is the pair that exercises both: pinyin has a legend row, and the
  // Hindi reader's table has a legend of its own in Devanagari.
  const base = await referenceSpec('zh-Hans', 'hi');
  const band = async (/** @type {import('../core/types.js').FieldId[]} */ fieldSet) => {
    const { plan } = await buildSheet(ctx, {
      ...base, fieldSet, head: { at: 'bottom', center: ['legend'] },
    });
    const runs = plan.faces[0].runs;
    const lowest = Math.max(...runs.map((r) => r.y));
    return runs.filter((r) => Math.abs(r.y - lowest) < 0.5).sort((a, b) => a.x - b.x);
  };

  const both = await band(['script', 'roman', 'gloss', 'respell', 'numeral']);
  assert.match(both.map((r) => r.text).join(''), /ǎ à = 1 2 3 4/,
    'the tone marks are named as tones');
  assert.ok(both.some((r) => /देवनागरी/.test(r.text)), "and the reader's own key is there too");

  const reading = await band(['script', 'roman', 'gloss', 'numeral']);
  assert.match(reading.map((r) => r.text).join(''), /ǎ à = 1 2 3 4/);
  assert.ok(!reading.some((r) => /देवनागरी/.test(r.text)),
    'no respelling column, no respelling key');

  const none = await band(['script', 'gloss', 'respell', 'numeral']);
  assert.ok(none.some((r) => /देवनागरी/.test(r.text)));
  assert.ok(!none.some((r) => /1 2 3 4/.test(r.text)),
    'no romanisation column, no romanisation key');

  // And the romanisation half is set in the Latin face rather than the reader's.
  // Noto Sans Devanagari, Thai and Hebrew draw none of `ǎ ǐ ǒ ǔ`, and the band is
  // otherwise one run in the reader's own stack -- so in the PDF, where there is no
  // system font to fall back to, the tone marks would have been empty boxes.
  const key = both.find((r) => /1 2 3 4/.test(r.text));
  assert.ok(key && key.fontId.startsWith('latin-'), `the key is Latin, got ${key?.fontId}`);
  assert.ok(both.some((r) => r.fontId.startsWith('deva-')),
    "while the reader's own half stays in the reader's face");
});

test("the reader's respelling key prints from the footer as from the header", async () => {
  // The legend's reader half was fetched only when `head` asked for it, so a footer
  // legend -- where the questionnaire puts it -- printed the romanisation key alone.
  const base = await referenceSpec('zh-Hans', 'hi');
  const fieldSet = /** @type {import('../core/types.js').FieldId[]} */ (['script', 'roman', 'gloss', 'respell', 'numeral']);
  const edgeRuns = async (/** @type {Partial<import('../core/types.js').SheetSpec>} */ bands, /** @type {'top'|'bottom'} */ edge) => {
    const { plan } = await buildSheet(ctx, { ...base, fieldSet, head: undefined, foot: undefined, ...bands });
    const runs = plan.faces[0].runs;
    const y = edge === 'top' ? Math.min(...runs.map((r) => r.y)) : Math.max(...runs.map((r) => r.y));
    return runs.filter((r) => Math.abs(r.y - y) < 0.5);
  };
  /** @type {[Partial<import('../core/types.js').SheetSpec>, 'top'|'bottom'][]} */
  const cases = [
    [{ foot: { span: 'full', center: ['legend'] } }, 'bottom'],
    [{ head: { span: 'full', center: ['legend'] } }, 'top'],
    [{ head: { span: 'full', right: ['page'] }, foot: { span: 'full', center: ['legend'] } }, 'bottom'],
  ];
  for (const [bands, edge] of cases) {
    const runs = await edgeRuns(bands, edge);
    assert.match(runs.map((r) => r.text).join(''), /ǎ à = 1 2 3 4/, `${JSON.stringify(bands)}: romanisation key`);
    assert.ok(runs.some((r) => /देवनागरी/.test(r.text)), `${JSON.stringify(bands)}: the reader's own key`);
  }
});

test('the logo slot draws the mark as paths and takes its width from the band', async () => {
  // The mark is the one head part that is not type: it goes on the face as path
  // marks, and the parts beside it are set as if a word of its width stood there.
  const base = await referenceSpec();
  const { plan } = await buildSheet(ctx, {
    ...base, head: { span: 'full', left: ['logo', 'page'] },
  });
  const face = plan.faces[0];
  const greens = new Set(LOGO_SHAPES.map((s) => s.fill));
  const marks = (face.paths ?? []).filter((p) => greens.has(p.fill ?? ''));
  assert.equal(marks.length, LOGO_SHAPES.length, 'the mark is drawn whole, each shape in its own green');
  const folio = face.runs.find((r) => /^\s?1 \/ \d+$/.test(r.text));
  assert.ok(folio, 'the folio still prints beside it');
  // To the right of the mark with half an em of air, and the mark centred on the
  // middle of the folio's capitals: it used to sit a word space from the text and
  // rest on the baseline, which set it close and high.
  const coords = (face.paths ?? []).flatMap((p) => (p.d.match(/-?[\d.]+/g) ?? []).map(Number));
  const xs = coords.filter((_, i) => i % 2 === 0);
  const ys = coords.filter((_, i) => i % 2 === 1);
  assert.ok(folio.x - Math.max(...xs) >= 0.45 * folio.size,
    `the folio starts ${(folio.x - Math.max(...xs)).toFixed(2)}pt after the mark`);
  const middle = (Math.min(...ys) + Math.max(...ys)) / 2;
  assert.ok(Math.abs(middle - (folio.y - 0.714 * folio.size / 2)) < 0.05 * folio.size,
    `the mark's middle ${middle.toFixed(2)} should sit on the capitals' ${(folio.y - 0.357 * folio.size).toFixed(2)}`);
  // Nothing is set for the mark's own part: it is drawn, not typed.
  assert.ok(!face.runs.some((r) => r.text.includes('\u2060')));

  // In mono the greens give way to ink.
  const mono = await buildSheet(ctx, {
    ...base, inkMode: 'mono', head: { span: 'full', left: ['logo'] },
  });
  assert.ok(!(mono.plan.faces[0].paths ?? []).some((p) => greens.has(p.fill ?? '')));
});

test('the head band is never set below the reader script’s own floor', async () => {
  // `headSize` was the theme's smallest field size flat, which is 5.22pt where
  // `scripts.csv` asks 5.4 for Arabic, Devanagari and Thai. It cost nothing while
  // every slot that shipped was effectively ASCII -- a folio, an emergency number, a
  // Latin exonym -- and `legend` is the first one that sets reader-language prose
  // there. The floor test above misses this by construction: every spec it solves has
  // `head.at: 'none'`, so the band it would check is not on the sheet.
  for (const source of ['ar', 'hi', 'th']) {
    const base = await referenceSpec('zh-Hans', source);
    const { plan } = await buildSheet(ctx, {
      ...base, head: { at: 'bottom', center: ['legend'], right: ['page'] },
    });
    const stack = ctx.corpus.scripts[ctx.corpus.languages[source].script];
    const floor = Number(stack.min_size_pt) + Number(base.paper.minSizeDelta);
    const runs = plan.faces[0].runs;
    const lowest = Math.max(...runs.map((r) => r.y));
    const band = runs.filter((r) => Math.abs(r.y - lowest) < 0.5);
    const own = band.filter((r) => r.fontId.startsWith(`${stack.font_stack}-`));
    assert.ok(own.length, `nothing in the band is set in ${source}'s own face`);
    for (const run of own) {
      assert.ok(run.size >= floor - 0.01,
        `a ${source} band run at ${run.size}pt is under its ${floor}pt floor`);
    }
  }
});

test('a band too long for its line is set smaller and whole, never cut short', async () => {
  // It was trimmed from the end with an ellipsis, which printed a different, wrong
  // label -- a pair missing its last letters, an emergency line missing its last
  // number. Smaller type still says the right thing, and under the reader's floor
  // the sheet says that too, rather than printing it without a word.
  const base = await referenceSpec('zh-Hans', 'en');
  const bandOf = (/** @type {any} */ plan) => {
    const runs = plan.faces[0].runs;
    const highest = Math.min(...runs.map((/** @type {any} */ r) => r.y));
    return runs.filter((/** @type {any} */ r) => Math.abs(r.y - highest) < 0.5);
  };
  const floor = Number(ctx.corpus.scripts[ctx.corpus.languages.en.script].min_size_pt)
    + Number(base.paper.minSizeDelta);
  const short = (await buildSheet(ctx, { ...base, head: { span: 'full', right: ['page'] } })).plan;
  const size = bandOf(short)[0].size;
  for (const words of [8, 40]) {
    const text = Array.from({ length: words }, (_, i) => `word${i}`).join(' ');
    const { plan } = await buildSheet(ctx, {
      ...base, head: { span: 'full', left: ['custom'], right: ['page'], text },
    });
    const band = bandOf(plan);
    const said = band.map((/** @type {any} */ r) => r.text).join('');
    assert.ok(said.includes(text), `the whole line is there: ${said}`);
    assert.ok(!said.includes('\u2026'), 'and nothing is cut short');
    const set = band[0].size;
    assert.ok(set <= size + 1e-6, `never larger than the band's own ${size}pt`);
    assert.equal(plan.warnings.some((w) => w.code === 'band-too-long'), set < floor - 1e-6,
      `warned exactly when under the ${floor}pt floor, at ${set}pt`);
  }
});

test('the narrow face is a smaller sheet, not only a different one', async () => {
  // Four typefaces cost nothing new: `stackFor` resolves `<stack>-<typeface>` and
  // falls back per script, and the condensed Latin faces were already subset for
  // the dense reference tables. Narrow earns its place on legibility rather than
  // taste -- it fits more per line, so the same eight faces afford larger type.
  const base = await referenceSpec('zh-Hans', 'en');
  const sans = await buildSheet(ctx, { ...base, typeface: 'sans' });
  const cond = await buildSheet(ctx, { ...base, typeface: 'cond' });
  assert.equal(cond.plan.faces.length, sans.plan.faces.length);
  assert.ok(cond.plan.scale > sans.plan.scale + 0.02,
    `narrow should afford more type, got ${cond.plan.scale} against ${sans.plan.scale}`);
  // And the Han is untouched, which is what the per-script fallback is for.
  const stacks = (/** @type {any} */ plan) => new Set(plan.faces.flatMap(
    (/** @type {any} */ f) => f.runs.map((/** @type {any} */ r) => r.fontId),
  ));
  assert.ok([...stacks(cond.plan)].some((id) => String(id).startsWith('cjk-sc-')));
  assert.ok(![...stacks(cond.plan)].some((id) => String(id) === 'latin-400'),
    'and the Latin is the condensed face throughout');
});

test('both halves of the row alternation are painted, once the card is not white', async () => {
  const base = await referenceSpec('zh-Hans', 'en');
  /** Row-height rects in the shade and paper colours, across the whole sheet. */
  const bands = async (/** @type {any} */ spec) => {
    const { plan, theme } = await buildSheet(ctx, spec);
    const shade = theme.colors.shade.toUpperCase();
    const paper = theme.colors.paper.toUpperCase();
    // Row bands only. A `note` block's own background is the same colour and the
    // same width, and it is not part of the alternation -- it is one box behind one
    // paragraph, and the slider has no business fading it. Its rounded corner is
    // what tells them apart.
    const wide = plan.faces.flatMap((f) => f.rects)
      .filter((r) => r.w > plan.pageW / 8 && r.h > 2 && r.r === undefined);
    return {
      shaded: wide.filter((r) => (r.fill ?? '').toUpperCase() === shade).length,
      light: wide.filter((r) => (r.fill ?? '').toUpperCase() === paper).length,
    };
  };

  // On white paper the light row *is* the paper, so painting it would be one
  // invisible rect per row -- about six hundred a sheet, which is real against a face
  // that compresses to 13KB. Only the shade is drawn.
  const plain = await bands(base);
  assert.ok(plain.shaded > 20, `expected shaded rows, got ${plain.shaded}`);
  assert.equal(plain.light, 0, 'nothing to show through, so nothing painted');

  // With a wash the light row has to be drawn, or the alternation stops being two
  // colours and becomes shade against whatever the gradient happens to be under that
  // row -- a different colour in every column.
  const washed = await bands({ ...base, background: { mode: 'sections', strength: 0.06 } });
  assert.equal(washed.shaded, plain.shaded, 'the shaded rows are the same rows');
  assert.ok(washed.light >= washed.shaded - 1,
    `every other row should be paper-filled, got ${washed.light} against ${washed.shaded}`);

  // And the slider fades the pair together rather than only the dark half.
  const half = await bands({
    ...base, background: { mode: 'sections', strength: 0.06, rowShading: 0.5 },
  });
  assert.equal(half.shaded, washed.shaded);
  assert.equal(half.light, washed.light);
  const off = await bands({
    ...base, background: { mode: 'sections', strength: 0.06, rowShading: 0 },
  });
  assert.equal(off.shaded, 0, 'at zero the shading is gone');
  assert.equal(off.light, 0, 'and so is the white behind it, or the card shows through one row in two');
});

test('a corner tab stays over the columns it takes its line from', async () => {
  // The other columns get the band's height back and start higher, and a long tab
  // was fitted to the whole width: its colour and type ran over their first rows.
  const base = await referenceSpec('zh-Hans', 'en');
  const text = 'Pocket phrases for the road, with every number you might need on the way';
  const overlap = (/** @type {{x:number,y:number,w:number,h:number}} */ a, /** @type {{x:number,y:number,w:number,h:number}} */ b) => (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h);
  for (const span of /** @type {const} */ (['left', 'right', 'center'])) {
    const { plan, theme } = await buildSheet(ctx, {
      ...base, foot: undefined, head: { span, left: ['custom'], text, fill: 'roles.comm' },
    });
    assert.equal(plan.geometry.columns, 4);
    const face = plan.faces[0];
    const tab = face.rects.find((r) => r.fill === theme.colors.roles.comm && r.h > 2 && r.y < 8);
    assert.ok(tab, `${span}: the tab is drawn`);
    const under = face.hits.filter((h) => overlap(tab, h));
    assert.deepEqual(under.map((h) => h.conceptId), [], `${span}: rows under the tab`);
  }
});

test('a wash is painted over coloured paper, not under it', async () => {
  // The paper rect went on the front of the list after the wash, so on any paper
  // that is not white an opaque page covered the tint or gradient the reader chose.
  const base = await referenceSpec('zh-Hans', 'en');
  for (const themeId of ['dark', 'parchment']) {
    for (const background of [{ mode: 'tint', color: '#334455' }, { mode: 'sections', strength: 0.06 }]) {
      const { plan, theme } = await buildSheet(ctx, { ...base, themeId, background: /** @type {any} */ (background) });
      const rects = plan.faces[0].rects;
      const page = (/** @type {any} */ r) => r.x === 0 && r.y === 0 && r.w === plan.geometry.pageW && r.h === plan.geometry.pageH;
      assert.equal(rects[0].fill, theme.colors.paper, `${themeId} ${background.mode}: the paper is first`);
      assert.ok(page(rects[0]));
      const washed = background.mode === 'tint'
        ? rects.findIndex((r, i) => i > 0 && page(r) && r.fill.toUpperCase() === '#334455')
        : rects.findIndex((r, i) => i > 0 && r.fill !== theme.colors.paper);
      assert.ok(washed > 0, `${themeId} ${background.mode}: the wash is drawn after the paper`);
    }
  }
});

test('a header and a footer are two bands, and a band may be a tab', async () => {
  const base = await referenceSpec('zh-Hans', 'en');
  /**
   * The topmost and bottom-most rows of runs on face 1.
   *
   * By content rather than by geometry: a band's own height has already come out of
   * the margin by the time anything is drawn, so `contentBox` called without it
   * reports a top *above* where the header sits and cannot be used to tell them
   * apart. The furniture is distinctive enough to recognise -- a folio, an emergency
   * line -- so the tests below say what they expect to read there.
   * @param {any} plan
   */
  const bandsOf = (plan) => {
    /** @type {Map<string, any[]>} */ const rows = new Map();
    for (const r of plan.faces[0].runs) {
      const key = r.y.toFixed(1);
      rows.set(key, [...(rows.get(key) ?? []), r]);
    }
    const ys = [...rows.keys()].map(Number).sort((a, b) => a - b);
    const row = (/** @type {number} */ y) => (rows.get(y.toFixed(1)) ?? [])
      .slice().sort((a, b) => a.x - b.x);
    return { top: row(ys[0]), bottom: row(ys[ys.length - 1]) };
  };
  const textOf = (/** @type {any[]} */ runs) => runs.map((r) => r.text).join('');

  // **Both at once**, which the old `at: 'none'|'top'|'bottom'` made impossible for no
  // reason but the shape of the type -- and a folio at the foot with the emergency
  // number at the head is an obvious thing to want.
  const both = await buildSheet(ctx, {
    ...base,
    head: { span: 'full', left: ['page'], right: ['pair'] },
    foot: { span: 'full', center: ['region'] },
  });
  const b = bandsOf(both.plan);
  assert.match(textOf(b.top), /1 \/ \d+/, 'a header should print');
  assert.match(textOf(b.bottom), /110/, 'and a footer at the same time');

  // The legacy shape still works, and `at: 'bottom'` becomes the foot rather than a
  // header nobody asked for. A spec of this shape is in `localStorage`, in exported
  // sheets and in `data/presets.json`.
  const legacy = await buildSheet(ctx, {
    ...base, head: /** @type {any} */ ({ at: 'bottom', left: ['page'] }),
  });
  const l = bandsOf(legacy.plan);
  assert.doesNotMatch(textOf(l.top), /1 \/ \d+/, 'at:bottom is not a header');
  assert.match(textOf(l.bottom), /1 \/ \d+/, 'at:bottom is a footer');

  // A tab gathers all three positions into one edge instead of spreading them.
  const tab = await buildSheet(ctx, {
    ...base, head: undefined, foot: { span: 'right', left: ['page'], center: ['region'] },
  });
  const runs = bandsOf(tab.plan).bottom;
  assert.match(textOf(runs), /1 \/ \d+/, 'the tab should print');
  const left = Math.min(...runs.map((/** @type {any} */ r) => r.x));
  assert.ok(left > tab.plan.pageW / 2,
    `a right tab should sit in the right half, starts at ${left.toFixed(1)}`);

  // **One space at every join, whatever meets there.** The emergency slot's own parts
  // end in spaces -- its regex captures the digits and the run after them -- and
  // shifting that space onto a separator that carried its own gave two spaces before
  // the bullet and one after, on some joins and not others. `measurer.width` drops a
  // trailing space, so a join's space has to sit on the leading side and there has to
  // be exactly one of it.
  for (const run of runs) {
    assert.ok(!/\s$/.test(run.text), `"${run.text}" ends in a space, which cannot measure`);
    assert.ok(!/^\s\s/.test(run.text), `"${run.text}" starts with more than one space`);
  }
  const joined = textOf(runs);
  assert.ok(!/ {2}/.test(joined), `doubled space in the band: ${JSON.stringify(joined)}`);
  assert.match(joined, /\u2022 /, 'the bullet takes a space on each side');

  // A band may be a colour of its own, which is a different question from emphasis.
  const red = await buildSheet(ctx, {
    ...base, head: { span: 'full', center: ['region'], colour: 'roles.alert' }, foot: undefined,
  });
  const fills = new Set(bandsOf(red.plan).top.map((/** @type {any} */ r) => r.fill));
  assert.equal(fills.size, 1, 'the whole band takes the colour, emphasis included');
  assert.equal([...fills][0], red.theme.colors.roles.alert);

  // And an empty band reserves no height, so the control may leave one switched on.
  const empty = await buildSheet(ctx, { ...base, head: { span: 'full' }, foot: undefined });
  const plainBox = contentBox((await buildSheet(ctx, { ...base, head: undefined })).plan.geometry, base.paper);
  assert.equal(contentBox(empty.plan.geometry, base.paper).height, plainBox.height);
});

test('a table of phrases folds into two columns, a table of single words does not', async () => {
  // Both halves of one report. The Russian sheet's "Quick responses" printed
  // `пожалуйстаpozhaluysta`: four columns of a quarter width each, and a row whose
  // phrases did not fit in them. Folding that table gives each side twice the
  // width; the months and the days of the week must *not* fold, because a column
  // of single words is exactly what four columns are for.
  const spec = await referenceSpec('ru', 'en');
  await loadFontsFor(ctx, spec.target, spec.source);
  const { plan } = await buildSheet(ctx, spec);

  /**
   * The first run of the target's own writing and the first of its romanisation,
   * for one row. Cells are painted column by column, so the leading bold run is
   * the script and the leading italic one is the romanisation whichever shape the
   * row is in -- which is the point: their positions are what differ.
   * @param {string} conceptId
   */
  const sides = (conceptId) => {
    for (const face of plan.faces) {
      const hit = face.hits.find((h) => h.conceptId === conceptId);
      if (!hit) continue;
      const runs = face.runs.filter((r) => r.x >= hit.x - 0.5 && r.x < hit.x + hit.w
        && r.y >= hit.y - 0.5 && r.y <= hit.y + hit.h);
      const script = runs.find((r) => r.bold && !r.italic);
      const roman = runs.find((r) => r.italic);
      assert.ok(script && roman, `${conceptId} is missing a script or a romanisation`);
      return { script, roman };
    }
    throw new Error(`${conceptId} is not on the sheet`);
  };

  // The report was about Quick responses, which folded while their respellings
  // spelled both halves of "да / верно"; with one reading each they fit four columns
  // and rightly stay there. The place words are the phrase table that still needs it.
  const folded = sides('place-words.visitor-center');
  assert.ok(Math.abs(folded.script.x - folded.roman.x) < 0.5,
    'a folded row stacks the romanisation under the writing, at the same left edge');
  assert.ok(folded.roman.y > folded.script.y + 1,
    'a folded row puts the romanisation on its own baseline');

  for (const day of ['days-of-week.monday', 'months.january']) {
    const flat = sides(day);
    assert.ok(flat.roman.x > flat.script.x + 1, `${day} should stay four columns wide`);
    assert.ok(Math.abs(flat.roman.y - flat.script.y) < 1,
      `${day} should keep its romanisation on the row's own baseline`);
  }
});

test('a sheet pinned at the scale ceiling gives back paper it cannot fill', async () => {
  // The previews that prompted this were Quenya's: four faces at the full nominal
  // 1.00 with a quarter to a third of the card blank, and the blank unevenly
  // spread, so one column ended 40% short of its neighbour. The existing giveback
  // would not shed the pair because `KEEP_GIVEBACK` compares the smaller fit to the
  // current one, and at the ceiling that ratio counts a loss that was never a gain:
  // the sheet is not at 1.00 because it needs to be, it is at 1.00 because it may
  // not be larger, so the pair it holds buys blank card and nothing else.
  //
  // `qya <- ar` was the sharpest case when this was written: two faces fit at 0.74,
  // more type than the Spanish reference sheet's own 0.47, and it was refused by a
  // hundredth.
  //
  // **That fixture expired, and the way it expired is worth recording.** The Quenya
  // pack went from 206 rows to 296, and at 296 the four faces are genuinely full --
  // every column within 1-4% of the foot, where this comment's "quarter to a third
  // blank" was measured. So the giveback correctly stops firing, `blankFraction`
  // never reaches `BLANK_GIVEBACK`, and the assertion failed for the right reason.
  // A regression guard keyed to one pack's coverage expires as soon as that pack is
  // filled in, which is the whole point of the project.
  //
  // So the sparseness is now specified rather than borrowed: Finnish is complete at
  // 771 rows and `priority: core` trims the bank by importance, which is a property
  // of the spec instead of a property of a language nobody has finished. To
  // re-derive a fixture if this one ever expires too, raise `CEILING_GIVEBACK` to
  // `KEEP_GIVEBACK` and look for a pair whose face count changes; `fi <- en` and
  // `ka <- en` are the other two that did at the time of writing.
  const thin = await referenceSpec('fi', 'ar', { priority: PRIORITY_STEPS.core });
  await loadFontsFor(ctx, thin.target, thin.source);
  const shed = (await buildSheet(ctx, thin)).plan;
  assert.equal(shed.geometry.faces, 2, 'two faces, not four');
  assert.ok(shed.scale >= 0.55 && shed.scale <= 1,
    `expected a comfortable fit on the smaller card, got ${shed.scale}`);

  // And the point of shedding: the card it produces is actually full. Measured on
  // the plan the renderer draws rather than on a reconstruction of it -- rebuilding
  // the atoms by hand to re-run `breakColumns` gave numbers that disagreed with the
  // rendered page, which is the trap this file already records for `fillLanguageSlots`.
  const box = contentBox(shed.geometry, thin.paper);
  const cols = shed.geometry.columns;
  const foot = box.top + box.height;
  for (const face of shed.faces) {
    const ends = Array.from({ length: cols }, () => box.top);
    for (const run of face.runs) {
      const i = Math.max(0, Math.min(cols - 1,
        Math.round((run.x - box.left) / (box.colWidth + box.columnGap))));
      ends[i] = Math.max(ends[i], run.y);
    }
    for (const end of ends) {
      assert.ok(foot - end < box.height * 0.1,
        `a column stops ${(((foot - end) / box.height) * 100).toFixed(0)}% short of the foot`);
    }
  }
});

test('and does not give back paper that would squeeze the type to its floor', async () => {
  // The other half, and the reason the ceiling test is absolute rather than "fewest
  // faces": `ar <- qya` sheds to two faces only at 0.45, which is `COMFORT` exactly
  // -- the line below which auto spends another pair rather than read squeezed. A
  // card at the comfort floor is not a better card than a card with some blank on
  // it, so this one keeps its four faces even though it is 28% empty.
  const squeezed = await referenceSpec('ar', 'qya');
  await loadFontsFor(ctx, squeezed.target, squeezed.source);
  const kept = (await buildSheet(ctx, squeezed)).plan;
  assert.equal(kept.geometry.faces, 4, 'four faces kept');
  assert.ok(kept.scale > COMFORT, `and read at ${kept.scale}, above the comfort floor`);
});

test('a corner tab costs only the columns it covers', async () => {
  // This file's own engine used to say the opposite in as many words -- "a tab still
  // costs its line, because the columns above or below it end where they end" -- and
  // charged every column the band's height whatever its span. The owner reported the
  // consequence twice, in the same terms both times: `left`, `right` and `center`
  // behaved exactly like `across`, indenting all four columns, so three of the four
  // options described a distinction the layout did not make. The whole point of a
  // corner tab is to keep the furniture out of the other columns' way.
  //
  // Asserted *within* one solve rather than against a bandless one: a band can change
  // the face count, the face count changes the scale, and the scale moves the first
  // baseline -- so comparing absolute y between two solves measures the type size as
  // much as the band. The claim is about the columns of one face relative to each
  // other, and that is what is checked.
  /** @param {import('../core/types.js').HeadBand} head */
  const firstInk = async (head) => {
    const one = await referenceSpec('es', 'en', { head });
    await loadFontsFor(ctx, one.target, one.source);
    const { plan } = await buildSheet(ctx, one);
    const columns = plan.geometry.columns;
    // The horizontal metrics do not depend on the bands -- `contentBox` takes their
    // height off the top and bottom only -- so a bandless box gives the right
    // column pitch for every case here. Dividing the page width by the column count
    // instead put the hits in the wrong buckets: the columns are inset by the
    // margins and separated by gaps, so the last column had no hits at all.
    const geom = contentBox(one.geometry, one.paper);
    const pitch = geom.colWidth + geom.columnGap;
    const tops = Array.from({ length: columns }, () => Infinity);
    // Hit boxes rather than runs, because a hit is content: the band's own folio
    // sits in the first column's x-range and above the columns, and measuring runs
    // reported it as column 0 starting 11pt higher than its neighbours under a
    // *full* band. Every hit, not only the ones carrying a `conceptId`: a column
    // that opens with a section heading has no concept at its top, so filtering to
    // concepts measured the first row *under* the heading and made level columns
    // look staggered by the height of one.
    for (const hit of plan.faces[0].hits) {
      const c = Math.min(columns - 1,
        Math.max(0, Math.round((hit.x - geom.left) / pitch)));
      tops[c] = Math.min(tops[c], hit.y);
    }
    return tops;
  };

  // A full-width bar is the one that genuinely costs everybody: all columns level.
  const full = await firstInk({ span: 'full', left: 'page', fill: 'section' });
  assert.ok(Math.max(...full) - Math.min(...full) < 1.5,
    `a full band should indent every column alike, got ${full.join(' ')}`);

  // A left tab pays for itself out of the first column only, which must therefore
  // start lower than every other column by about the band's height.
  const left = await firstInk({ span: 'left', left: 'page', fill: 'section' });
  const restOfLeft = left.slice(1);
  assert.ok(left[0] > Math.max(...restOfLeft) + 4,
    `a left tab should indent only its own column, got ${left.join(' ')}`);
  assert.ok(Math.max(...restOfLeft) - Math.min(...restOfLeft) < 1.5,
    `the columns a left tab misses should be level, got ${left.join(' ')}`);

  // And a right tab out of the last, which is the mirror and catches an off-by-one
  // in the column-to-bin mapping that a left-only test would pass.
  const right = await firstInk({ span: 'right', left: 'page', fill: 'section' });
  const last = right.length - 1;
  const restOfRight = right.slice(0, last);
  assert.ok(right[last] > Math.max(...restOfRight) + 4,
    `a right tab should indent only the last column, got ${right.join(' ')}`);
  assert.ok(Math.max(...restOfRight) - Math.min(...restOfRight) < 1.5,
    `the columns a right tab misses should be level, got ${right.join(' ')}`);
});

test('a tab may fill the corner or run the whole edge, and an edge moves the columns rather than covering them', async () => {
  // Two more tabs, asked for in these words: one that "covers the entire corner
  // instead of just projecting in from the side (so it would be flush with the top of
  // the face)", and one that "can span the entire column it sits above or below".
  //
  // Both are `fillReach`, which is deliberately not a `span`. `span` says where the
  // band's *content* sits and it runs along the width; this says how far the band's
  // *colour* goes and it runs the other way, into the page's own margin. Keeping them
  // apart is what lets the two be chosen independently, and what makes the last
  // assertion in this test true.
  //
  // **The rail is a lane beside the column, not a stripe behind it.** The literal
  // request cannot be printed: a column is full of black vocabulary at 5-9pt, and a
  // saturated stripe behind it costs the card the one thing on it that has to be read
  // -- rendered and looked at, it turns the first column into a broken venetian blind.
  // Laid in the margin alone it sat flush against the words, which the owner reported
  // as covering them, and on a bordered printer mostly fell off the paper. So it takes
  // a lane of its own and the columns move in: the thumb index a dictionary uses.
  /** @param {Partial<import('../core/types.js').SheetSpec>} overrides */
  const solve = async (overrides) => {
    const one = await referenceSpec('es', 'en', overrides);
    await loadFontsFor(ctx, one.target, one.source);
    const { plan, theme: used } = await buildSheet(ctx, one);
    return { plan, theme: used, geom: contentBox(one.geometry, one.paper) };
  };
  /** @type {import('../core/types.js').HeadBand} */
  const tab = { span: 'left', left: 'theme', fill: 'section' };
  const band = await solve({ head: tab });
  const corner = await solve({ head: { ...tab, fillReach: 'corner' } });
  const edge = await solve({ head: { ...tab, fillReach: 'edge' } });

  /** The fill's own rectangles: the only ones that start at the paper's left edge. */
  const fills = (/** @type {any} */ o) => o.plan.faces[0].rects
    .filter((/** @type {any} */ r) => r.x === 0 && r.w > 0);
  const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 1e-9;

  // `band` is the default and is what a tab has always been: the band's own strip,
  // with paper still showing above it.
  assert.equal(fills(band).length, 1, 'the default tab is one rectangle');
  assert.ok(fills(band)[0].y > 0,
    `the default tab leaves paper above it, got y ${fills(band)[0].y}`);

  // `corner` is that same rectangle run on to the page's own edge: flush on two sides,
  // and grown *upwards* only. Its inner edge may not move, because that edge is the
  // boundary with the columns and the columns are where they are.
  const [cornerTab] = fills(corner);
  assert.equal(fills(corner).length, 1);
  assert.equal(cornerTab.y, 0, 'a corner tab is flush with the top of the face');
  assert.ok(near(cornerTab.w, fills(band)[0].w), 'and no wider: it grows up, not sideways');
  assert.ok(near(cornerTab.h, fills(band)[0].y + fills(band)[0].h),
    `and down to the same inner edge, got ${cornerTab.h}`);
  assert.ok(cornerTab.h > fills(band)[0].h + 1, 'so it is taller than the strip it grew from');

  // `edge` keeps that corner and adds a rail down the outer side for the whole height
  // of the face: wider than the margin, so it prints inside a printer's border too, and
  // stopping a column gap short of the first column's words.
  const rail = fills(edge).find((/** @type {any} */ r) => near(r.h, edge.plan.pageH));
  assert.ok(rail, `an edge tab should carry a full-height rail, got ${JSON.stringify(fills(edge))}`);
  assert.equal(rail.y, 0, 'the rail runs from the top of the page');
  assert.ok(rail.w > edge.geom.left + 1,
    `the rail has a lane beyond the margin: ${rail.w} against a ${edge.geom.left}pt margin`);
  const gap = edge.plan.geometry.columnGap;
  const minX = (/** @type {any} */ o) => Math.min(...o.plan.faces.flatMap(
    (/** @type {any} */ f) => f.hits.map((/** @type {any} */ h) => h.x)));
  assert.ok(minX(edge) >= rail.w + gap - 1e-9,
    `no word may sit on the rail or its gutter: a row starts at ${minX(edge)}, the rail ends at ${rail.w}`);
  assert.ok(minX(edge) > minX(band) + 1, 'so the columns have moved in to make room');
  assert.ok(fills(edge).some((/** @type {any} */ r) => r.y === 0 && r.h < edge.plan.pageH),
    'and it keeps the corner block the label sits on');

  // The label stays white, bold, on the fill and above the words in its own column.
  // White type over a column of black vocabulary is the one thing that would make this
  // a defect instead of a mark, so it is asserted rather than assumed -- and a corner
  // or edge fill is two to three times the strip's height, which is why the line is
  // re-centred in it rather than left on the strip's own baseline.
  for (const [name, o] of /** @type {const} */ ([['band', band], ['corner', corner], ['edge', edge]])) {
    const label = o.plan.faces[0].runs.find((/** @type {any} */ r) => r.bold && r.fill === '#ffffff');
    assert.ok(label, `${name}: the tab carries a bold white label`);
    const chip = fills(o).find((/** @type {any} */ r) => r.h < o.plan.pageH);
    assert.ok(label.y > chip.y && label.y < chip.y + chip.h,
      `${name}: the baseline ${label.y} should sit inside the fill ${chip.y}..${chip.y + chip.h}`);
    // Optically centred, within a third of the type size of the fill's middle. Left on
    // the strip's baseline the line reads as having slid to the bottom of the block.
    const middle = chip.y + chip.h / 2;
    assert.ok(Math.abs(label.y - label.size * 0.35 - middle) < label.size / 3,
      `${name}: the line sits ${(label.y - label.size * 0.35 - middle).toFixed(2)}pt off centre`);
    const ownColumn = o.plan.faces[0].hits.filter((/** @type {any} */ h) => h.x < chip.x + chip.w);
    const firstInk = Math.min(...ownColumn.map((/** @type {any} */ h) => h.y));
    assert.ok(label.y < firstInk,
      `${name}: the label at ${label.y} must sit above its column's first row at ${firstInk}`);
  }

  // **A corner moves not a single word.** It grows into the page's own margin and
  // the strip already charged, so it fits the same vocabulary in the same places;
  // only the rail asks for room, and it asked above.
  const hitsOf = (/** @type {any} */ o) => o.plan.faces.flatMap(
    (/** @type {any} */ f, /** @type {number} */ i) => f.hits.map(
      (/** @type {any} */ h) => `${i} ${h.x.toFixed(4)} ${h.y.toFixed(4)}`),
  );
  assert.deepEqual(hitsOf(corner), hitsOf(band), 'a corner tab must not move the vocabulary');

  // A right tab mirrors it, which catches the off-by-one a left-only test would pass.
  const right = await solve({ head: { ...tab, span: 'right', fillReach: 'edge' } });
  const rightRail = right.plan.faces[0].rects
    .find((/** @type {any} */ r) => near(r.h, right.plan.pageH));
  assert.ok(rightRail, 'a right edge tab carries a rail too');
  assert.ok(near(rightRail.x + rightRail.w, right.plan.pageW),
    `which reaches the right edge of the paper, got ${rightRail.x + rightRail.w}`);
  const maxRight = Math.max(...right.plan.faces.flatMap(
    (/** @type {any} */ f) => f.hits.map((/** @type {any} */ h) => h.x + h.w)));
  assert.ok(maxRight <= rightRail.x - gap + 1e-9,
    `and starts a column gap clear of the last column: rows end at ${maxRight}, the rail starts at ${rightRail.x}`);

  // A centred tab has no outer margin to run down -- the same reason it does not bleed
  // sideways either -- so `edge` gives it the flush corner and no rail.
  const middle = await solve({ head: { ...tab, span: 'center', fillReach: 'edge' } });
  assert.ok(!middle.plan.faces[0].rects.some((/** @type {any} */ r) => near(r.h, middle.plan.pageH)),
    'a centred tab has no edge to run a rail down');
  assert.ok(middle.plan.faces[0].rects.some((/** @type {any} */ r) => r.y === 0 && r.w > 0),
    'but it is still flush with the top of the face');

  // Black and white means black and white. The tab resolves `theme.colors` itself
  // rather than going through `makePalette`, so it was the one mark on a mono sheet
  // still printing a section colour -- against an `ink-mode.mono` warning that
  // promises "section colours are gone" in those words. It cost little while a tab was
  // a chip; a rail is the height of the face.
  const mono = await solve({ head: { ...tab, fillReach: 'edge' }, inkMode: 'mono' });
  assert.ok(fills(mono).length >= 2, 'the mono sheet still gets its corner and its rail');
  for (const r of fills(mono)) {
    assert.equal(r.fill.toLowerCase(), mono.theme.colors.ink.toLowerCase(),
      'a mono tab prints in the ink, not in a role colour');
  }
  // Low ink keeps the colour, for the reason the same warning gives: the coloured
  // marks carry the section coding and only the shading goes.
  const low = await solve({ head: { ...tab, fillReach: 'edge' }, inkMode: 'low-ink' });
  assert.notEqual(fills(low)[0].fill.toLowerCase(), low.theme.colors.ink.toLowerCase());
});

test('a face can wear the name of its own theme, in white on a solid tab', async () => {
  // The identification problem this answers, in the owner's words: a stack of cards
  // printed on white paper is hard to tell apart. A tab is a colour you can see from
  // the edge, and the `theme` slot puts the word on it -- "Essentials", "Travel" --
  // so a face says what it is about without being read.
  //
  // The five colour roles *are* the thematic grouping: the section wash already says
  // which one a face belongs to, so there is nothing new to group and no second
  // taxonomy for anyone to keep in step. The label and the `fill: 'section'` colour
  // are taken from the same computed dominant role, which is why they cannot disagree.
  const spec = await referenceSpec('es', 'en', {
    head: { span: 'left', left: 'theme', fill: 'section' },
  });
  await loadFontsFor(ctx, spec.target, spec.source);
  const { plan } = await buildSheet(ctx, spec);

  const titles = new Set(['Essentials', 'Money & food', 'Travel', 'Stay & time', 'Emergency']);
  for (const [i, face] of plan.faces.entries()) {
    // The tab is unshifted to the front of the rect list and runs to the page edge.
    const tab = face.rects[0];
    assert.ok(tab && tab.x === 0 && tab.w > 0 && tab.w < plan.pageW,
      `face ${i + 1} should carry a left tab, got ${JSON.stringify(tab)}`);
    // White and bold, which is what makes it legible on a saturated fill and a title
    // rather than furniture: every other slot is a number or a key, set small and quiet.
    const label = face.runs.find((r) => r.bold && r.fill === '#ffffff');
    assert.ok(label, `face ${i + 1} should carry a bold white label`);
    assert.ok(titles.has(label.text),
      `face ${i + 1} label ${label.text} is not a theme name`);
    // The tab's colour is a role colour, not the ink or the rule.
    assert.match(tab.fill ?? '', /^#[0-9A-Fa-f]{6}$/);
    assert.notEqual(tab.fill, '#FFFFFF');
  }
});
