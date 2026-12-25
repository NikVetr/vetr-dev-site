// Solve a sheet: measure, split, break into columns, flush, and emit a LayoutPlan.
//
// The plan holds absolute point positions and text already broken into single
// lines, so every renderer -- DOM preview, SVG/PNG, PDF -- draws the same thing
// and none of them makes a layout decision.

import { LOGO_ASPECT, LOGO_SHAPES } from '../logo-shapes.js';
import { resolveField } from '../fonts.js';
import { emergencyNote } from '../pack.js';
import { buildAtoms } from './atoms.js';
import { breakColumns } from './columnbreak.js';
import { backgroundRects } from './background.js';
import { cornerOrnaments, gutterOrnaments, motifFor, ornamentRule } from '../ornaments.js';
import { elvenInset, elvenFrame, elvenHeading } from '../elven-frame.js';
import { placeColumn, grownPaint } from './justify.js';

// Scale 0 puts every field at the smallest size its own script can carry, so the
// search has no separate floor to respect.
const SCALE_MIN = 0.02;
const SCALE_MAX = 1.8;
/**
 * Auto-fit will not inflate type past the theme's own sizes, even when there is
 * room. Those sizes were transcribed from a hand-tuned original, so exceeding them
 * is not an improvement -- and for a CJK target it actively hurts: a Japanese
 * entry that fits on one line at nominal size wraps at 1.04x, because the string
 * has almost no break opportunities. Leftover space goes to the glue instead,
 * which is what the LaTeX original did with its `fil` row stretch and is where its
 * airiness came from. A reader who wants bigger type can still ask for it; SCALE_MAX
 * is the ceiling for that explicit choice.
 */
const AUTO_SCALE_MAX = 1;
/** How much wider a gutter is at a fold, in points: room for the crease and the line. */
export const FOLD_GUTTER = 14;
/**
 * The exception: a card that is mostly blank at nominal size is not airy, it is
 * empty. When the smallest face count still leaves more than this fraction of the
 * columns unfilled, the type may grow past the theme's sizes -- to `SCALE_MAX`, the
 * same ceiling a reader's explicit choice has -- and an even anchor may come down to
 * a single face, printed one-sided. Morse is the case: forty-nine one-line rows
 * covered a quarter of a two-face card, and the gallery showed a thumbnail that was
 * three parts paper. Every other pack in the gallery is over four fifths full and
 * never reaches this.
 */
const SPARSE = 0.5;
const AUTOFIT_STEPS = 7;
/**
 * The fit search runs on a grid rather than on the continuum. 0.005 of scale is
 * well under a tenth of a point of type, so nothing visible is lost -- and it
 * means every candidate face count probes the *same* scales, which lets them share
 * measured atoms. Without it the searches drifted apart and each face count paid
 * for its own measurement: 4.6s on the fully translated Japanese sheet.
 */
const SCALE_STEP = 0.01;

// A sheet is printed double-sided, so faces come in pairs: one sheet is two faces,
// and an odd count means running a sheet with a blank back. Auto therefore steps in
// twos on paper -- from the card's own count, which carries the parity rather than
// imposing it.
const FACE_STEP = 2;
/**
 * **A screen steps in ones.** It has no back, so there is no pair to keep: its
 * natural count is one, and stepping in twos from there went 1, 3, 5. Twenty-five
 * rows that needed a little over one phone face came out as three -- eleven rows,
 * nine, and two -- every one of them sparse, when two faces held them at 0.91.
 * @param {import('../types.js').Geometry} g
 */
const faceStep = (g) => (g.screen ? 1 : FACE_STEP);
/** The ceiling on the auto face search.
 *
 * It was 24, which is generous for paper -- twelve sheets for one card set -- and far
 * too low for the case that actually needs the room: a phone screen is one narrow
 * column and no paper at all, so the whole 784-concept bank wants three dozen faces
 * and there is nothing to spend by giving them. Below the ceiling the search reported
 * `no-fit` and offered to shed sections instead, which is a worse answer than more
 * faces for a sheet nobody prints. The search is one cheap monotone test per
 * candidate, so the higher ceiling costs nothing. */
const MAX_AUTO_FACES = 64;

// Below this the type is close enough to its floor to read as squeezed, so auto
// spends another pair of faces instead. Set under the Japanese reference sheet's
// own 0.478, which is a legitimate, deliberately tight layout that should not be
// second-guessed.
export const COMFORT = 0.45;
/**
 * When a face pair is worth giving back, as two ratios.
 *
 * `BLANK_GIVEBACK` is how much of the card has to be empty before the paper is worth
 * questioning at all, and `KEEP_GIVEBACK` is how much of the type size may be spent
 * to shed it. Ratios rather than lengths, so neither depends on the page size or the
 * column count, and each states a sentence: *a quarter of the card is blank* and
 * *half the paper is worth at most a quarter of the type*.
 *
 * Both are needed and each blocks a different mistake. Without the blank gate, a
 * dense sheet sheds paper too -- `es <- en` at eight faces fits six at better than
 * three quarters of its scale, so it would give up a pair it is using. Without the
 * keep gate, a merely thin sheet sheds paper it should keep: an Arabic sheet read by
 * a Quenya reader fits one pair less only at 0.45 against 1.00, which is half the
 * type for half the paper and the wrong way round.
 */
const BLANK_GIVEBACK = 0.25;
const KEEP_GIVEBACK = 0.75;
/**
 * The keep gate, for a sheet already fitted at `AUTO_SCALE_MAX`.
 *
 * `KEEP_GIVEBACK` asks what fraction of the type size a pair of faces is worth, and
 * at the ceiling that question has no answer: the sheet is not at 1.00 because it
 * needs to be, it is at 1.00 because it may not be larger. The pair it is holding
 * buys blank card and nothing else, so a ratio against 1.00 counts a loss that was
 * never a gain -- which is how `qya <- ar` came to keep four faces with a third of
 * the card empty when two faces fit at 0.74, refused by a hundredth.
 *
 * So at the ceiling the test is absolute rather than proportional, and 0.55 is where
 * the two cases the engine has on record fall either side. Above it: `qya <- ar` at
 * 0.74, `qya <- hi` at 0.66, `sv <- qya` at 0.63, `he <- qya` at 0.57, each halving
 * its paper for type still larger than the Spanish reference sheet's own 0.47.
 * Below it: `ar <- qya` at 0.45, which is `COMFORT` exactly -- the squeeze line -- and
 * is the case `KEEP_GIVEBACK` above was written to refuse. Landing *on* the comfort
 * floor to save paper is not a trade this makes; clearing it by a real margin is.
 */
const CEILING_GIVEBACK = 0.55;

/** A column left this fraction of itself empty is reported as loose. */
export const LOOSE_FRACTION = 0.06;

/**
 * Usable content box, after the printer's own margins. Borderless printing
 * enlarges the page to guarantee bleed, so the outer edge is cropped and the safe
 * area has to be inset by half the enlargement on each side.
 * @param {import('../types.js').Geometry} g
 * @param {import('../types.js').PaperSpec} paper
 */
/**
 * How tall a running head or foot is, as a multiple of the theme's smallest type.
 * One line plus the air that keeps it off the first row.
 */
/** How tall the furniture band is, in multiples of the type it is set in. It was
 * 2.1 -- a whole blank line above the text and most of one below -- which is a lot
 * of a 360pt card to spend on a folio. 1.5 leaves a half-line of air on each side,
 * which is what furniture needs and no more. */
const HEAD_LINES = 1.5;

/**
 * @param {import('../types.js').Geometry} g
 * @param {import('../types.js').PaperSpec} paper
 * @param {{top:number, bottom:number, left?:number, right?:number}} [bands] the two
 *   furniture bands' heights, and the lanes an edge tab's rail takes down either side
 * @param {number} [frame] space reserved for an ornamental frame
 */
export function contentBox(g, paper, bands = { top: 0, bottom: 0 }, frame = 0) {
  const insetX = paper.borderless ? (g.pageW * paper.oversprayPct) / 200 : paper.nonprintablePt;
  const insetY = paper.borderless ? (g.pageH * paper.oversprayPct) / 200 : paper.nonprintablePt;
  // A lock screen's reserved bands are the same shape as a printer's dead zone:
  // area the sheet may not use because something else will be there. So they go
  // through the same max(), and every downstream consumer -- the breaker, the
  // auto-fit, all three renderers -- needs no knowledge of them.
  const reserveTop = g.pageH * (g.reserve?.top ?? 0);
  const reserveBottom = g.pageH * (g.reserve?.bottom ?? 0);
  // A band is *added* to the margin rather than max()ed into it: a printer's dead
  // zone and a lock screen's clock are areas the sheet may not use, where a running
  // head is area the sheet is using for something else. Taking the larger of the two
  // would let a wide margin swallow the head's own line. Two independent heights
  // rather than one signed number, since a header and a footer can both be on -- and
  // an edge tab's rail is the same kind of thing turned on its side.
  const left = Math.max(g.marginLeft, insetX) + (bands.left ?? 0) + frame;
  const right = Math.max(g.marginRight, insetX) + (bands.right ?? 0) + frame;
  const top = Math.max(g.marginTop, insetY, reserveTop) + (bands.top ?? 0) + frame * 1.5;
  const bottom = Math.max(g.marginBottom, insetY, reserveBottom) + (bands.bottom ?? 0) + frame * 1.5;
  const columnGap = g.columnGap + frame * 0.65;
  const width = g.pageW - left - right;
  const height = g.pageH - top - bottom;
  // **A fold is a wider gutter.** A bifold card folds between its middle columns,
  // a trifold at two places; the gutter there takes `FOLD_GUTTER` more so nothing
  // is printed on the crease, and the dashed line the renderer draws down it shows
  // where to fold. Every gap is listed, so a column's x is a sum rather than a
  // multiple, and `colX` is the one place that sum is made.
  const every = g.fold && g.columns % g.fold === 0 ? g.columns / g.fold : 0;
  const gaps = Array.from({ length: Math.max(0, g.columns - 1) },
    (_, i) => columnGap + (every && (i + 1) % every === 0 ? FOLD_GUTTER : 0));
  const colWidth = (width - (g.columns - 1) * columnGap - (every ? (g.columns / every - 1) * FOLD_GUTTER : 0)) / g.columns;
  // Written as the flat card always was -- `c * (colWidth + columnGap)` -- plus the
  // fold gutters left of the column, so an unfolded card's coordinates are the same
  // bytes they were and the shipped packs stay byte-identical to a fresh solve.
  /** @param {number} c  the x of column `c`'s left edge */
  const colX = (c) => left + c * (colWidth + columnGap) + (every ? Math.floor(c / every) * FOLD_GUTTER : 0);
  const folds = gaps.flatMap((gap, i) => (every && (i + 1) % every === 0 ? [colX(i + 1) - gap / 2] : []));
  return {
    left, top, width, height,
    colWidth,
    columnGap,
    gaps, colX, folds,
    clipped: g.marginLeft < insetX || g.marginTop < insetY,
    insetX, insetY,
  };
}

/**
 * Whether the chosen paper demands a larger minimum than the theme's smallest
 * field, which is the one case where "smallest legible size" cannot be honoured.
 * @param {SolveInput} input
 */
function paperTooCoarse(input) {
  const { theme, spec, corpus } = input;
  const targetIso = corpus.languages[spec.target].script;
  const sourceIso = corpus.languages[spec.source].script;
  const shown = new Set(spec.fieldSet);
  /** @type {{field:string, size:number, floor:number, script:string}|null} */ let worst = null;

  for (const template of Object.values(theme.templates)) {
    for (const f of /** @type {any} */ (template).fields) {
      if (!shown.has(f.field)) continue;
      const iso = resolveField(f.field, targetIso, sourceIso, corpus.scripts).iso;
      const script = corpus.scripts[iso];
      if (!script) continue;
      const floor = Number(script.min_size_pt) + Number(spec.paper.minSizeDelta);
      if (floor > f.size && (!worst || floor - f.size > worst.floor - worst.size)) {
        worst = { field: f.field, size: f.size, floor, script: script.name };
      }
    }
  }
  return worst;
}

/**
 * Columns the reader switched on that will print nothing on this sheet.
 *
 * A field draws only where two things meet: a template with a cell for it, and rows
 * with something in that cell. Both halves have failed silently. `script_alt`, `ipa`
 * and `literal` were in no template at all for a while, so three of the seven
 * toggles were no-ops; `ipa` now has its cell in `entry` and is still empty in every
 * language in the corpus, so it is a no-op again for an entirely different reason.
 * The symptom is identical either way -- a checkbox that does nothing, in the panel
 * whose whole subject is where text lands -- so this answers the reader's question
 * rather than either cause, and it stops answering it the moment the column is
 * filled.
 * @param {SolveInput} input
 * @returns {import('../types.js').FieldId[]}
 */
function emptyColumns({ blocks, theme, spec, corpus }) {
  /** @type {Set<string>} */ const drawn = new Set();
  let anyRows = false;
  for (const block of blocks) {
    const rows = block.rows;
    if (block.kind !== 'items' || !rows?.length) continue;
    anyRows = true;
    const template = theme.templates[block.templateId ?? 'entry'];
    for (const f of /** @type {import('../types.js').FieldStyle[]} */ (template.fields)) {
      if (!drawn.has(f.field) && rows.some((r) => (r.values[f.field] ?? '').trim())) {
        drawn.add(f.field);
      }
    }
  }
  // A blank sheet has nothing to say about any column; `nothing-selected` says the
  // useful thing instead.
  if (!anyRows) return [];
  // Two columns are empty without anything being missing. `numeral` is not a column
  // a reader turns on -- it is the gloss cell under another name, which the panel
  // keeps in the set regardless. And a Latin-script language declares no
  // romanisation system, so `roman` is inapplicable rather than unfilled, which is
  // why the panel disables the romanisation menu instead of offering one; reporting
  // it would be true and useless on nine of the sixteen languages.
  const noRomanisation = !corpus.languages[spec.target].romanizations;
  return spec.fieldSet.filter((f) => (
    f !== 'numeral' && !drawn.has(f) && !(f === 'roman' && noRomanisation)
  ));
}

/**
 * @typedef {Object} SolveInput
 * @property {import('../types.js').Block[]} blocks
 * @property {any} theme
 * @property {import('../types.js').SheetSpec} spec
 * @property {Awaited<ReturnType<import('../pack.js').loadCorpus>>} corpus
 * @property {ReturnType<import('../measure.js').createMeasurer>} measurer
 * @property {ReturnType<import('../fonts.js').createFontRegistry>} registry
 * @property {Record<string,string>} [emergencyLabels]  the ten service words in the
 *   reader's language, from `data/registry/emergency-labels/<source>.csv`. Passed in
 *   for the same reason the legend is -- the solver does not load files -- and needed
 *   because the head band's `region` slot builds the same note the section does: with
 *   the default it printed `police` and `ambulance` in English on every sheet, for all
 *   twenty-three readers, while the note block two inches below it was correct.
 * @property {string} [respellLegend]  the reader's own key to the respelling column,
 *   from the `legend` field of their rule table. Passed in rather than read here,
 *   because the solver does not load files. The romanisation half of the same slot
 *   needs no parameter: it is keyed on the target, so it is already in `corpus`.
 */

/**
 * The two bands, normalised, with the old single-band shape migrated.
 *
 * A spec saved before a header and a footer could both be on carries
 * `head: {at, left, center, right, text}` -- in `localStorage`, in an exported
 * sheet.json, and in `data/presets.json`. `at` is the discriminator: the new shape has
 * no such field, so its presence identifies the old one exactly, and an `at` of
 * `'bottom'` becomes the foot rather than a header nobody asked for.
 * @param {import('../types.js').SheetSpec} spec
 * @returns {{top: import('../types.js').HeadBand|null, bottom: import('../types.js').HeadBand|null}}
 */
export function headBands(spec) {
  const legacy = /** @type {any} */ (spec.head);
  if (legacy && typeof legacy.at === 'string') {
    if (legacy.at === 'none') return { top: null, bottom: null };
    // `span`, `fill` and `fillReach` all postdate the `at` form, so a spec carrying
    // `at` usually has none of them and gets the defaults. It is not always usual,
    // though: a hand-written spec or a dev script can set `at` beside them, and
    // hardcoding `span: 'full'` here dropped both without a word -- which is how a
    // tab that was working came to look like a tab that was not.
    /** @type {import('../types.js').HeadBand} */
    const band = {
      span: legacy.span ?? 'full',
      ...(legacy.fill ? { fill: legacy.fill } : {}),
      ...(legacy.fillReach ? { fillReach: legacy.fillReach } : {}),
      left: legacy.left,
      center: legacy.center,
      right: legacy.right,
      text: legacy.text,
    };
    return legacy.at === 'top' ? { top: band, bottom: null } : { top: null, bottom: band };
  }
  return {
    top: /** @type {import('../types.js').HeadBand|null} */ (spec.head ?? null),
    bottom: spec.foot ?? null,
  };
}

/**
 * Whether a band asks for anything at all.
 *
 * Height has to be reserved before any slot is resolved -- `contentBox` runs before
 * there is a face to put a folio number on -- so this reads the *spec* rather than the
 * text. A band whose three positions are empty reserves nothing, which is what lets
 * the control leave a band switched on while the reader empties it.
 * @param {import('../types.js').HeadBand|null|undefined} band
 */
function bandAsks(band) {
  if (!band) return false;
  return ['left', 'center', 'right'].some((side) => {
    const held = /** @type {any} */ (band)[side];
    return (Array.isArray(held) ? held : [held]).filter(Boolean).length > 0;
  });
}

/**
 * Whether a band's tab runs a rail down this side of the face: an `edge` tab over
 * the columns on that side, which a centred one is not.
 * @param {import('../types.js').HeadBand|null|undefined} band @param {'left'|'right'} side
 */
function railsOn(band, side) {
  if (!bandAsks(band) || !band?.fill || band.fillReach !== 'edge') return false;
  const span = band.span ?? 'full';
  return span === 'full' || span === side;
}

/**
 * How tall each band is for this spec, in points, zero where there is none -- and
 * how wide a lane an edge tab's rail takes down either side.
 *
 * **The rail moves the columns rather than lying against them.** It used to be the
 * margin alone, which put a saturated stripe flush against the first and last
 * columns' words, and on a printer with an unprintable border left it mostly off
 * the paper. So it is a band on its side: as wide as a band is tall, plus a column
 * gap of paper before the words, added to the margin the way a band is -- and a
 * wider margin still makes a wider rail.
 * @param {SolveInput} input
 */
function headBandPt(input) {
  const bands = headBands(input.spec);
  const pt = headSize(input) * HEAD_LINES;
  const lane = (/** @type {'left'|'right'} */ side) => (
    railsOn(bands.top, side) || railsOn(bands.bottom, side) ? pt + input.spec.geometry.columnGap : 0);
  return {
    top: bandAsks(bands.top) ? pt : 0,
    bottom: bandAsks(bands.bottom) ? pt : 0,
    left: lane('left'),
    right: lane('right'),
  };
}

/**
 * Which columns a band's span actually sits over.
 *
 * **A corner tab now costs only the columns it covers.** This file used to say the
 * opposite in as many words -- "a tab still costs its line, because the columns
 * above or below it end where they end" -- and charged every column the band's
 * height whatever its span. The owner reported the consequence twice, and it is the
 * right report: the whole point of putting the furniture in one corner is to keep it
 * out of the way of the other columns, and if all four are indented anyway then
 * `left`, `right` and `center` differ from `across` only in where a few words sit.
 * Three of the four options were describing a distinction the layout did not make.
 *
 * Coverage comes from the span rather than from the painted tab's width, which is
 * the only non-circular choice: the tab is sized by the text it holds, the text is
 * fitted to the content box, and the box is what this decides. It is also what a
 * reader expects a control called "left tab" to mean.
 *
 * `fillReach` is deliberately not read here: no reach changes which columns pay for
 * the band's line. A corner grows into the page's own margin and the strip already
 * charged; an edge tab's rail does ask for room, but sideways, as a lane beside the
 * outer columns that `headBandPt` reserves.
 * @param {import('../types.js').HeadBand|null|undefined} band
 * @param {number} columns
 * @returns {Set<number>} column indices, empty where the band asks for nothing
 */
function bandColumns(band, columns) {
  if (!bandAsks(band)) return new Set();
  const span = band?.span ?? 'full';
  if (span === 'full') return new Set(Array.from({ length: columns }, (_, c) => c));
  if (span === 'left') return new Set([0]);
  if (span === 'right') return new Set([columns - 1]);
  // Centre: the middle column, or both of them on an even count, because a tab
  // centred between two columns overhangs each of them.
  const mid = (columns - 1) / 2;
  return new Set(columns % 2 ? [mid] : [Math.floor(mid), Math.ceil(mid)]);
}

/**
 * Per-bin column tops and heights, given a content box already charged the full
 * band height. A column the band does not cover gets that height back, and starts
 * higher by it.
 *
 * Indexed by bin -- `face * columns + column` -- which is the breaker's own index,
 * so the two never have to be reconciled.
 * @param {SolveInput} input
 * @param {{top:number, height:number}} box
 * @param {number} faces @param {number} columns
 */
function columnGeometry(input, box, faces, columns) {
  const band = headBandPt(input);
  const bands = headBands(input.spec);
  const covers = {
    top: bandColumns(bands.top, columns),
    bottom: bandColumns(bands.bottom, columns),
  };
  /** @type {number[]} */ const tops = [];
  /** @type {number[]} */ const heights = [];
  for (let bin = 0; bin < faces * columns; bin += 1) {
    const c = bin % columns;
    const above = covers.top.has(c) ? 0 : band.top;
    const below = covers.bottom.has(c) ? 0 : band.bottom;
    tops.push(box.top - above);
    heights.push(box.height + above + below);
  }
  return { tops, heights };
}

/**
 * The type furniture is set in: the smallest the theme uses, but never below the
 * *reader's* own script floor.
 *
 * The band is one line in the reader's face, and the theme's smallest field is
 * 5.22pt where `scripts.csv` asks 5.4 for Arabic, Devanagari, Thai and tengwar. That
 * cost nothing while every slot that shipped was effectively ASCII -- a folio, an
 * emergency number, a Latin exonym -- and the `legend` slot is the first one that
 * sets reader-language prose there, which is exactly what the floor is for. Measured:
 * without this, an `ar`, `hi` or `th` reader's band prints at 5.20 against its own
 * 5.40, and `tests/solve.test.mjs` misses it because every spec it solves has
 * `head.at: 'none'`.
 * @param {SolveInput} input
 */
function headSize({ theme, spec, corpus }) {
  const sizes = Object.values(theme.templates)
    .flatMap((/** @type {any} */ tmpl) => (tmpl.fields ?? []).map((/** @type {any} */ f) => f.size))
    .filter((/** @type {any} */ n) => typeof n === 'number');
  const script = corpus.scripts[corpus.languages[spec.source].script];
  return Math.max(
    sizes.length ? Math.min(...sizes) : 5.2,
    Number(script.min_size_pt) + Number(spec.paper.minSizeDelta),
  );
}

/**
 * The head's two slots, resolved to text.
 *
 * Derived rather than typed wherever it can be, so a label stays right when the
 * pair or the region changes underneath it -- which is the whole reason this is not
 * simply two strings.
 * @param {import('./index.js').SolveInput} input
 * @param {number} face  zero-based
 * @param {number} faces
 * @param {import('../types.js').HeadBand} band
 * @param {string|null} [theme]  the face's dominant colour role, for `theme`
 */
function headText(input, face, faces, band, theme) {
  const { spec, corpus } = input;
  const name = (/** @type {string} */ code) => corpus.languages[code]?.exonym_en ?? code;

  /** @param {import('../types.js').HeadSlot} [slot] @returns {import('../types.js').HeadPart[]} */
  const one = (slot) => {
    if (slot === 'page') return [{ text: `${face + 1} / ${faces}`, bold: false }];
    if (slot === 'pair') {
      // A spaced en dash, as a Chinese–English dictionary is named: the Latin face has
      // no arrow, and a glyph it lacks is measured as one width and drawn from some
      // other font at another, which set the page number on top of the pair's last
      // letter in a right tab.
      return [{ text: `${name(spec.target)} \u2013 ${name(spec.source)}`, bold: false }];
    }
    if (slot === 'region') {
      const text = emergencyNote(
        corpus, spec.region, spec.source, input.emergencyLabels ?? {},
      )?.text ?? '';
      if (!text) return [];
      // The digits bold and the service words plain. This is the one piece of
      // furniture somebody reads in an emergency, and a number set in the same
      // 5.2pt muted grey as everything else is a number nobody finds -- so the part
      // that has to be found is the part that is emphasised.
      return text.split(/(\d[\d\s/-]*)/).filter(Boolean)
        .map((part) => ({ text: part, bold: /\d/.test(part) }));
    }
    // The card's own key, and the only slot with two parts, because the two columns
    // it explains are keyed differently: a respelling is written for the *reader* and
    // comes from their rule table, while the marks in a romanisation belong to the
    // *target* and come from the registry. Each part prints only when its own column
    // does. Before that gate the slot printed the respelling key whether or not the
    // respelling column was shown, so a reader who answered "I can read the script"
    // in the quiz -- `proficiency: 'reading'`, which drops `respell` and keeps
    // `roman` -- got a key for a column that was not on their card and none for the
    // column that was.
    //
    // Romanisation first, because `fit()` trims the band from the end and the part
    // that has to survive the trim is the one whose absence is a *positive* error: a
    // reader who has never met pinyin reads `ǎ` as a short vowel and says the wrong
    // tone with confidence, where a reader who misses the respelling key drops a
    // device and loses information, which is what those tables were built to degrade
    // into.
    if (slot === 'legend') {
      const shown = new Set(spec.fieldSet);
      /** @type {import('../types.js').HeadPart[]} */ const parts = [];
      const roman = shown.has('roman')
        ? corpus.romanLegends[`${spec.target}__${spec.romanization}`] : '';
      const respell = shown.has('respell') ? (input.respellLegend ?? '').trim() : '';
      if (roman) parts.push({ text: roman, bold: false, latin: true });
      // The bullet rides on the front of the second part rather than being a part of
      // its own, so trimming the band cannot leave a dangling separator behind.
      if (respell) {
        parts.push({ text: parts.length ? ` \u2022 ${respell}` : respell, bold: false });
      }
      return parts;
    }
    // The face's own super-section, bold, for the solid tab a stack of printed
    // cards is told apart by. The five colour roles *are* the thematic grouping --
    // the wash already says which one a face belongs to, and this puts the word on
    // it -- so there is nothing new to group and nothing for a reader to maintain.
    // Bold because it is a title rather than furniture: every other slot here is a
    // number or a key, set small and quiet, and this one is the thing you read from
    // across a table.
    if (slot === 'theme') {
      const title = theme ? input.corpus.roleTitles?.[theme] : '';
      return title ? [{ text: title, bold: true }] : [];
    }
    if (slot === 'custom') return [{ text: (band.text ?? '').trim(), bold: false }];
    // The mark. A word joiner for text: not whitespace, so `spaceParts` keeps it,
    // and zero width, so nothing is drawn where the paths go. No space either side:
    // the mark's own air (`logoAir`) is the gap, on whichever side has a neighbour.
    if (slot === 'logo') return [{ text: '\u2060', bold: false, logo: true }];
    return [];
  };

  /** A position's slots, joined with a bullet. A saved spec may hold a bare slot. */
  /** @param {import('../types.js').HeadSlot|import('../types.js').HeadSlot[]} [at] */
  const position = (at) => {
    const slots = (Array.isArray(at) ? at : [at]).filter(Boolean);
    /** @type {import('../types.js').HeadPart[]} */ const out = [];
    for (const slot of slots) {
      const parts = one(slot).filter((p) => p.text);
      if (!parts.length) continue;
      // A bullet between words, not beside the mark: a mark is its own separator.
      if (out.length && !out[out.length - 1].logo && !parts[0].logo) {
        out.push({ text: ' \u2022', bold: false, sep: true });
      }
      out.push(...parts);
    }
    return spaceParts(out);
  };

  return {
    left: position(band.left),
    center: position(band.center),
    right: position(band.right),
  };
}

/** The mark's height in the band: a little over the type size, so it reads as a
 * mark beside a line of type rather than as one more glyph in it.
 * @param {number} size */
const logoSize = (size) => size * 1.15;

/** Noto Sans's cap height, in ems: the mark is centred on the middle of the capitals,
 * which is where a line of type visibly sits. Its bottom used to rest just under the
 * baseline, which set a mark taller than the capitals high against the words. */
const CAP_HEIGHT = 0.714;

/** The air between the mark and a part beside it, in ems of the band's type: half an
 * em rather than the word space it used to get, which set the mark against the first
 * letter as though it were one more glyph -- and text *before* the mark got none. */
const LOGO_AIR = 0.5;

/** The mark's air in ems, on whichever sides have a neighbour.
 * @param {import('../types.js').HeadPart[]} parts @param {number} i */
const logoAir = (parts, i) => LOGO_AIR * ((i > 0 ? 1 : 0) + (i < parts.length - 1 ? 1 : 0));

/**
 * The logo as path marks, `h` points tall with its top-left corner at (`x`, `y`).
 *
 * The shapes are stored in a box one point tall with coordinates alternating x, y,
 * so placing them is one pass over the numbers. In mono the greens become ink and
 * the light card becomes paper: two tones, like everything else on a mono sheet.
 * @param {number} x @param {number} y @param {number} h
 * @param {string|null} ink  the ink colour when the sheet is mono, else null
 * @returns {import('../types.js').PathMark[]}
 */
function logoMarks(x, y, h, ink) {
  const dark = ink ?? '';
  const tone = (/** @type {string} */ colour) => (!dark ? colour
    : colour === '#ffffff' || colour === '#d6f2da' ? '#ffffff' : dark);
  return LOGO_SHAPES.map((shape) => {
    let axis = 0;
    const d = shape.d.replace(/-?[\d.]+/g, (n) => {
      axis += 1;
      return (Number(n) * h + (axis % 2 ? x : y)).toFixed(3);
    });
    return {
      x: 0, y: 0, w: h * LOGO_ASPECT, h, d,
      fill: tone(shape.fill),
      stroke: shape.stroke ? tone(shape.stroke) : 'none',
      strokeWidth: (shape.strokeWidth ?? 0) * h,
    };
  });
}

/**
 * Put the spaces where they can be measured, exactly one of them at each join.
 *
 * **A part may not end in a space.** `measurer.width` drops a trailing one --
 * `"110 "` measures exactly as wide as `"110"` -- so advancing the pen by each part's
 * own width closed up every gap and the emergency line came out as
 * `China:110police·119fire·120ambulance`. A leading space *is* counted, so a space at
 * a join belongs on the front of the part that follows it.
 *
 * Moving them was not enough, and that was the wonky bullet spacing. The emergency
 * slot's own parts already end in spaces -- its regex captures the digits *and* the
 * run after them, so `"police "` is one part -- and shifting that space onto a
 * separator that carried its own leading space gave `"  \u2022"`: two spaces before the
 * bullet and one after it, on some joins and not others, depending entirely on
 * whether the slot to the left happened to end in whitespace. So the spaces are
 * *normalised* rather than shifted -- collapsed to exactly one wherever either side
 * had any -- which makes every join in the band identical whatever meets there.
 * @param {import('../types.js').HeadPart[]} parts
 * @returns {import('../types.js').HeadPart[]}
 */
function spaceParts(parts) {
  const out = parts.map((part) => ({ ...part }));
  for (let i = 0; i < out.length - 1; i += 1) {
    const trailing = /\s+$/.test(out[i].text);
    if (trailing) out[i].text = out[i].text.replace(/\s+$/, '');
    // A separator always takes a space on both sides, and it cannot ask for the one
    // on its right by carrying it: that space would be trailing, and trailing spaces
    // do not measure. So the rule is stated here rather than encoded in the string,
    // which is also what makes `" \u2022"` the only correct way to write one.
    if (trailing || out[i].sep || /^\s/.test(out[i + 1].text)) {
      out[i + 1].text = ` ${out[i + 1].text.replace(/^\s+/, '')}`;
    }
  }
  // A separator that lost its neighbour to a trim would otherwise print alone.
  return out.filter((part, i) => part.text.trim() && !(part.sep && i === out.length - 1));
}

/**
 * Several positions' parts as one bullet-joined group, for a tab.
 *
 * The same separator a single position's slots take, and the same rule that keeps it
 * measurable: a separator carries its spaces on the *leading* side, because
 * `measurer.width` drops a trailing one.
 * @param {import('../types.js').HeadPart[][]} groups
 * @returns {import('../types.js').HeadPart[]}
 */
function joinParts(groups) {
  /** @type {import('../types.js').HeadPart[]} */ const out = [];
  for (const group of groups.filter((g) => g.length)) {
    if (out.length) out.push({ text: ' \u2022', bold: false, sep: true });
    out.push(...group);
  }
  return spaceParts(out);
}

/**
 * @param {SolveInput} input
 * @returns {import('../types.js').LayoutPlan}
 */
export function layout(input) {
  const { blocks, theme, spec, corpus, measurer, registry } = input;
  const band = headBandPt(input);
  const bands = headBands(spec);
  const frame = elvenInset(spec);
  const box = contentBox(spec.geometry, spec.paper, band, frame);
  if (box.colWidth <= 0 || box.height <= 0) {
    const message = 'The page has no usable space after margins, columns and reserved areas.';
    throw Object.assign(new Error(message), {
      code: 'invalid_request', issues: [{ code: 'invalid_value', path: 'settings.geometry', message }],
    });
  }
  // Which columns the bands sit over, and so which of them pay for the line. `box`
  // stays charged for both bands; `columnGeometry` hands the height back to the
  // columns a corner tab does not cover.
  const cols = (/** @type {number} */ faces) => columnGeometry(
    input, box, faces, spec.geometry.columns,
  );
  /** @type {import('../types.js').Warning[]} */ const warnings = [];

  const targetScript = corpus.scripts[corpus.languages[spec.target].script];
  // Nothing can render below its script's floor now, so the search runs from 0.
  const scaleFloor = SCALE_MIN;
  const coarse = paperTooCoarse(input);

  // Atoms depend on the scale and the column width, not on how many columns there
  // are, so the same set is valid for every candidate face count. Auto-faces tries
  // several counts and each runs its own fit search, which meant the same scales
  // were measured three times over -- 4.6s on the fully translated Japanese sheet.
  // The breaker only reads atoms, so sharing them is safe.
  /** @type {Map<number, import('./atoms.js').Atom[]>} */ const measured = new Map();
  const measureOnly = (/** @type {number} */ scale) => {
    const key = Math.round(scale * 1e6);
    let atoms = measured.get(key);
    if (!atoms) {
      atoms = buildAtoms({
        blocks, theme, spec, corpus, measurer, registry, colWidth: box.colWidth, scale,
        withPaint: false,
      });
      measured.set(key, atoms);
    }
    return atoms;
  };

  const autoFaces = spec.autoFaces !== false;
  const resolved = autoFaces
    ? solveFaces(measureOnly, box, spec, scaleFloor,
      (/** @type {number} */ n) => cols(n).heights)
    : { faces: spec.geometry.faces, scale: null };
  const faces = resolved.faces;
  const bins = faces * spec.geometry.columns;

  let scale = resolved.scale ?? spec.scale;
  let noFit = autoFaces && resolved.scale === null && spec.scale <= 0;
  if (!autoFaces && spec.scale <= 0) {
    const fitted = autofit(measureOnly, cols(faces).heights, bins, scaleFloor);
    scale = fitted ?? scaleFloor;
    noFit = fitted === null;
  }
  if (autoFaces && resolved.scale === null) {
    scale = spec.scale > 0 ? spec.scale : scaleFloor;
    noFit = true;
  }
  if (noFit) {
    warnings.push({
      code: autoFaces ? 'no-fit.auto' : 'no-fit.pinned',
      severity: 'error',
      params: { faces: autoFaces ? MAX_AUTO_FACES : faces, columns: spec.geometry.columns },
      message: autoFaces
        ? `Even ${MAX_AUTO_FACES} faces of ${spec.geometry.columns} `
          + `${spec.geometry.columns === 1 ? 'column' : 'columns'} will not hold this at a `
          + 'legible size.'
        : `The content will not fit ${faces} ${faces === 1 ? 'face' : 'faces'} of `
          + `${spec.geometry.columns} `
          + `${spec.geometry.columns === 1 ? 'column' : 'columns'} at a legible size.`,
      fixes: findFixes(input, box, scaleFloor),
    });
  }
  if (coarse) {
    warnings.push({
      code: 'paper-too-coarse',
      severity: 'warn',
      params: {
        script: coarse.script,
        floor: coarse.floor.toFixed(2),
        field: coarse.field,
        size: coarse.size.toFixed(2),
      },
      message: `This paper needs ${coarse.script} text at ${coarse.floor.toFixed(2)}pt, but the `
        + `theme sets its ${coarse.field} column at ${coarse.size.toFixed(2)}pt. That column is `
        + 'enlarged to stay readable, which costs room elsewhere. Photo stock holds finer type.',
    });
  }
  for (const field of emptyColumns(input)) {
    warnings.push({
      code: 'empty-column',
      severity: 'warn',
      params: { field },
      message: `The ${field} column is switched on, but nothing on this sheet has one, `
        + 'so it prints nothing. Fill it in with the CSV import, or switch the column off.',
    });
  }
  if (targetScript.word_break === 'dict') {
    warnings.push({
      code: 'no-dictionary-breaking',
      severity: 'warn',
      params: { script: targetScript.name },
      message: `${targetScript.name} needs dictionary line breaking, which is not `
        + 'implemented yet; lines may break mid-word.',
    });
  }
  const thinnest = Math.min(
    ...Object.values(theme.templates).map((/** @type {any} */ t) => Math.min(t.rulePt, t.accentPt)),
    ...Object.values(theme.headings).map((/** @type {any} */ h) => h.rulePt),
  );
  if (thinnest < spec.paper.minRulePt - 1e-6) {
    warnings.push({
      code: 'hairline-too-thin',
      severity: 'warn',
      params: { thinnest: thinnest.toFixed(2), minimum: spec.paper.minRulePt.toFixed(2) },
      message: `The thinnest rule is ${thinnest.toFixed(2)}pt, below the `
        + `${spec.paper.minRulePt.toFixed(2)}pt this paper can hold. It may print `
        + 'as nothing. Try photo stock, or a theme with heavier rules.',
    });
  }
  if (spec.inkMode !== 'full') {
    warnings.push({
      code: spec.inkMode === 'mono' ? 'ink-mode.mono' : 'ink-mode.lowInk',
      severity: 'info',
      message: spec.inkMode === 'mono'
        ? 'Black and white: section colours are gone, so headings are told apart by '
          + 'their icons and titles alone.'
        : 'Low ink: row shading is off. Coloured rules are kept, since they carry '
          + 'the section coding.',
    });
  }
  // Emergency numbers are the one thing on the sheet that must not be guessed, so
  // an unreviewed set is left off and said out loud rather than quietly printed.
  const emergency = emergencyNote(corpus, spec.region);
  if (spec.region && !emergency) {
    warnings.push({
      code: 'no-emergency-numbers',
      severity: 'warn',
      params: { region: spec.region },
      message: `No emergency numbers on file for ${spec.region}. Look them up before `
        + 'you travel and add them with the CSV import.',
    });
  } else if (emergency?.reason === 'unreviewed') {
    warnings.push({
      code: 'emergency-unreviewed',
      severity: 'warn',
      params: { region: emergency.region.iso3166 },
      message: `The emergency numbers on file for ${emergency.region.name_en} have not `
        + 'been checked by a fluent speaker, so they are left off the sheet. Verify them '
        + 'and raise their confidence, or add your own with the CSV import.',
    });
  }
  if (box.clipped) {
    warnings.push({
      code: 'margin-below-safe-area',
      severity: 'warn',
      params: { inset: box.insetX.toFixed(1), preset: spec.paper.presetId },
      message: `Margins were widened to ${box.insetX.toFixed(1)}pt to stay inside `
        + `the ${spec.paper.presetId} printable area.`,
    });
  }

  // Downstream -- the renderers, imposition, the balance solver -- works from the
  // resolved count, so auto is invisible past this point.
  const geometry = { ...spec.geometry, faces };
  const atoms = buildAtoms({
    blocks, theme, spec: { ...spec, geometry }, corpus, measurer, registry,
    colWidth: box.colWidth, scale, withPaint: true,
  });
  if (!atoms.length) {
    warnings.push({
      code: 'nothing-selected',
      severity: 'warn',
      message: 'Nothing is selected, so the sheet is blank. Switch a section back on '
        + 'in the content panel.',
    });
  }
  const faceCols = cols(faces);
  const broken = breakColumns(atoms, faceCols.heights, bins);
  if (broken.failure) {
    // Only speak once. The no-fit warning above already explains this in the
    // reader's terms and carries the remedies; the breaker's own message is
    // internal detail.
    if (!noFit) {
      warnings.push({
        code: 'break-failed',
        severity: 'error',
        params: {
          scale: spec.scale.toFixed(2),
          columns: spec.geometry.faces * spec.geometry.columns,
        },
        message: spec.scale > 0
          ? `At ${spec.scale.toFixed(2)}x the content does not fit `
            + `${spec.geometry.faces * spec.geometry.columns} columns.`
          : broken.failure,
        fixes: findFixes(input, box, scaleFloor),
      });
    }
    return {
      pageW: spec.geometry.pageW, pageH: spec.geometry.pageH,
      faces: [], warnings, scale, looseness: [], geometry: { ...spec.geometry, faces }, bands: band,
    };
  }

  /** @type {import('../types.js').Face[]} */ const faceList = [];
  let bandSmallest = Infinity;
  /** @type {number[]} */ const looseness = [];
  for (let f = 0; f < faces; f += 1) {
    /** @type {import('../types.js').Face} */
    const face = { rects: [], runs: [], icons: [], hits: [] };
    // Where each atom landed, for a `sections` background: the wash follows the
    // columns, so it needs the placed rectangles rather than the block list.
    /** @type {{colorRole:string, x:number, y:number, w:number, h:number}[]} */
    const placed = [];
    for (let c = 0; c < spec.geometry.columns; c += 1) {
      const bin = f * spec.geometry.columns + c;
      const indices = broken.columns[bin] ?? [];
      const x = box.colX(c);
      const columnAtoms = indices.map((i) => atoms[i]);
      const { offsets, grow, residual, room } = placeColumn(
        columnAtoms, faceCols.tops[bin], broken.slack[bin], spec.flush !== false,
      );
      // What the gaps could not take, not what is left after the rows were grown into
      // it: that is still room a row could have, which is what "Balance columns" and
      // the loose-columns note are asking about.
      looseness.push(room);
      // Slack the glue could not absorb without opening a canyon is left over, and
      // it has to go *somewhere*. Against a neighbour it goes at the bottom, because
      // a short column whose first row no longer lines up with the column beside it
      // looks like a mistake rather than like whitespace. With no neighbour there is
      // nothing to line up with, so it splits above and below -- which is what the
      // phone wallpaper needs: at the `minimum` priority step the content is one
      // face and ends 19% early, and 71pt of blank under the last row reads as the
      // sheet having been cut off, between a reserved clock band above it and a
      // reserved widget band below.
      const drop = spec.geometry.columns === 1 ? residual / 2 : 0;
      columnAtoms.forEach((atom, k) => {
        const dy = offsets[k] + drop;
        if (atom.colorRole) {
          placed.push({
            colorRole: atom.colorRole, x, y: dy, w: box.colWidth, h: atom.height + grow[k],
          });
        }
        if (!atom.paint) return;
        const paint = grow[k] ? grownPaint(atom.paint, atom.height, grow[k]) : atom.paint;
        for (const r of paint.rects) face.rects.push({ ...r, x: r.x + x, y: r.y + dy });
        for (const p of paint.paths ?? []) {
          const mark = { ...p, x: p.x + x, y: p.y + dy };
          const cut = spec.geometry.pageW / 2;
          if (mark.x < cut && mark.x + mark.w > cut) {
            // Odd columns or asymmetric margins may put a rule across the cut.
            // Give each half a complete motif instead of slicing a leaf in two.
            const motif = motifFor(spec.ornamentStyle, spec.target);
            if (motif) for (const [start, end] of [[mark.x, cut - 0.5], [cut + 0.5, mark.x + mark.w]]) {
              if (end - start >= 2) {
                const segment = frame
                  ? { ...elvenHeading(end - start, mark.y, mark.h, end - start, mark.stroke)[0], x: start }
                  : ornamentRule(motif, start, mark.y, end - start, mark.h, mark.stroke);
                (face.paths ??= []).push(segment);
              }
            }
          } else (face.paths ??= []).push(mark);
        }
        for (const r of paint.runs) face.runs.push({ ...r, x: r.x + x, y: r.y + dy });
        for (const i of paint.icons) face.icons.push({ ...i, x: i.x + x, y: i.y + dy });
        for (const h of paint.hits) face.hits.push({ ...h, x: h.x + x, y: h.y + dy });
      });
    }
    // The running head, drawn after the columns so it is never something the
    // breaker has to reason about: its band came out of the margin in `contentBox`,
    // so by here the space is already its own.
    for (const edge of /** @type {const} */ (['top', 'bottom'])) {
      if (!band[edge]) continue;
      const bandSpec = /** @type {import('../types.js').HeadBand} */ (bands[edge]);
      const size = headSize(input);
      // The face's dominant colour role, by placed height. Computed once, before
      // the band's text, so the `theme` label and a `fill: 'section'` tab cannot
      // disagree about which section a face is mostly about.
      const faceTheme = (() => {
        /** @type {Map<string, number>} */ const byRole = new Map();
        for (const p of placed) {
          if (!p.colorRole) continue;
          byRole.set(p.colorRole, (byRole.get(p.colorRole) ?? 0) + p.h);
        }
        let best = null;
        let most = 0;
        // Ties break on the role name so a face cannot change colour between two
        // otherwise identical solves.
        for (const [role, h] of [...byRole].sort((a, b) => a[0].localeCompare(b[0]))) {
          if (h > most) { most = h; best = role; }
        }
        return best;
      })();
      const { left, center, right } = headText(input, f, faces, bandSpec, faceTheme);
      // The band's own baseline: one line of furniture with half a line of air on
      // each side of it. A tab that reaches past the band's strip moves it, which is
      // `y` a few lines down; this is where it sits when nothing has.
      const baseline = edge === 'top'
        ? box.top - size * 0.9
        : box.top + box.height + size * 1.35;
      // The reader's own face: a running head is read by whoever the sheet is
      // glossed into, the same as the gloss column.
      const sourceIso = corpus.languages[spec.source].script;
      const stack = registry.stackFor(corpus.scripts[sourceIso].font_stack, spec.typeface);
      /** @type {import('../measure.js').RunStyle} */
      const style = {
        stack, size, weight: 400, italic: false, leading: size * 1.2,
        dir: /** @type {'ltr'|'rtl'} */ (corpus.scripts[sourceIso].direction),
        wordBreak: /** @type {'space'|'any'|'dict'} */ (corpus.scripts[sourceIso].word_break),
        slotAsRule: false,
      };
      // Two things a part may vary from the band's own style. Emphasis, and being set
      // in Latin: the romanisation half of the `legend` slot quotes the *target's*
      // marks, and the reader's own face may not draw them -- Noto Sans Thai,
      // Devanagari and Hebrew carry none of `ǎ ǐ ǒ ǔ ṭ ḍ ṇ ṣ`, so in the PDF, where
      // there is no system font to fall back to, they would be empty boxes. Free,
      // because `stacksFor` loads `latin` for every pair to set the romanisation and
      // IPA columns.
      const latin = resolveField(
        'roman', corpus.languages[spec.target].script, sourceIso, corpus.scripts,
      );
      // A theme colour key, resolved the way `themeColors` keys are so that a role
      // reads as the section colour the reader already sees on the card.
      /** @param {string|undefined} which */
      const themeColour = (which) => (which
        ? spec.themeColors?.[which]
          ?? (which.startsWith('roles.')
            ? theme.colors.roles?.[which.slice(6)]
            : /** @type {any} */ (theme.colors)[which])
          ?? null
        : null);
      /**
       * `fill: 'section'` takes the colour of whichever section owns most of this
       * face, so a tab says what the card is about without anyone naming it -- and
       * says something *different* on each face, which is the point when the cards
       * are printed and stacked. Weighted by height rather than counted by heading,
       * because a section with twenty rows is more what the face is about than one
       * with two, and `placed` is already carrying exactly that for the sections
       * wash.
       */
      // `section` follows the face's own dominant role; any other value is an
      // explicit theme colour key; empty is no tab at all.
      const fillRole = bandSpec.fill === 'section'
        ? (faceTheme ? themeColour(`roles.${faceTheme}`) : null)
        : themeColour(bandSpec.fill);
      // Black and white means black and white. `makePalette` collapses every role to
      // the ink for the columns and the `ink-mode.mono` warning promises it in those
      // words -- "section colours are gone" -- and the tab was the one mark still
      // printing in colour under it, because it resolves `theme.colors` itself rather
      // than going through that palette. It cost little while a tab was a chip in a
      // corner; a `fillReach: 'edge'` rail is the height of the face and makes the
      // contradiction impossible to miss. White type on black is what a filing tab
      // wants anyway. Low ink keeps its colour, for the reason the same warning
      // gives: the coloured marks carry the section coding, and only the shading goes.
      const fillColour = fillRole && spec.inkMode === 'mono' ? theme.colors.ink : fillRole;
      // On a tab the type is white, because the tab is a solid colour chosen to be
      // seen from the edge of a stack and any of the theme's inks would be reading
      // dark on dark. A `colour` set alongside still wins: someone who has asked
      // for a particular ink has asked for it.
      const bandColour = themeColour(bandSpec.colour) ?? (fillColour ? '#ffffff' : null);
      /**
       * **How far the colour reaches, and where that leaves the type.**
       *
       * `span` places the band's content along the width; this is the other axis,
       * and it is the one a reader looking at a stack of cards cares about. Three
       * values, each strictly more ink than the last and none of them costing a
       * column a single point -- see `bandColumns`.
       *
       * `band` is what a tab has always been: the band's own strip, bleeding to the
       * paper on the side `span` names, with paper still showing above it. `corner`
       * runs the same rectangle on to the page's own edge, so the colour is flush on
       * two sides and the corner is solid. `edge` keeps that corner and adds a rail
       * down the outer margin for the whole height of the face.
       *
       * **The rail is a lane beside the column, not a stripe behind it.** "The whole
       * column" is what was asked for and it is not what can be printed: a column is
       * full of black vocabulary at 5-9pt, and a saturated stripe behind it costs the
       * card the one thing on it that has to be read. So the rail takes its own lane
       * -- the margin, a band's width more, and a column gap of paper before the words
       * (`headBandPt`) -- and the columns move in to make room. It is the thumb index
       * a dictionary uses, and it identifies a fanned stack the way a corner tab
       * identifies an offset one.
       */
      const reach = fillColour ? (bandSpec.fillReach ?? 'band') : 'band';
      // The fill's rectangle. Its *inner* edge never moves, whatever the reach: that
      // edge is the boundary with the columns, and the columns are where they are.
      const strip = edge === 'top'
        ? { top: reach === 'band' ? baseline - size : 0, bottom: baseline + size * 0.45 }
        : {
          top: baseline - size * 0.85,
          bottom: reach === 'band' ? baseline + size * 0.6 : geometry.pageH,
        };
      // A corner or an edge tab is two to three times the height of the band's strip,
      // and type left on the strip's own baseline reads as having slid to the bottom
      // of it. So the line is centred in whatever shape the fill makes -- optically,
      // a third of the type size above the baseline, which is about where the middle
      // of a cap sits. It moves up into the margin, which is the one direction with
      // nothing in it. Unchanged for `band`, so every tab printed so far still sets
      // its line exactly where it did.
      const y = reach === 'band'
        ? baseline
        : (strip.top + strip.bottom) / 2 + size * 0.35;
      /** @param {import('../types.js').HeadPart} part @param {number} [at] */
      const styleOf = (part, at = size) => ({
        ...style,
        size: at,
        leading: at * 1.2,
        weight: /** @type {number} */ (part.bold ? 700 : 400),
        ...(part.latin ? {
          stack: registry.stackFor(latin.stack, spec.typeface),
          dir: latin.dir,
          wordBreak: /** @type {'space'|'any'|'dict'} */ (corpus.scripts[latin.iso].word_break),
        } : {}),
      });
      /** @param {import('../types.js').HeadPart[]} parts @param {number} [at] */
      const widthOf = (parts, at = size) => parts.reduce(
        (sum, part, i) => sum + (part.logo
          ? logoSize(at) * LOGO_ASPECT + logoAir(parts, i) * at
          : measurer.width(part.text, styleOf(part, at))),
        0,
      );

      const span = bandSpec.span ?? 'full';
      const groups = span === 'full' ? [left, center, right] : [joinParts([left, center, right])];
      const inked = groups.filter((parts) => parts.length);
      const natural = inked.reduce((sum, parts) => sum + widthOf(parts), 0)
        + size * Math.max(0, inked.length - 1);
      // **Smaller, never shorter.** A line that does not fit is set smaller, whole.
      // It used to be trimmed from the end with an ellipsis, and a trimmed label says
      // a different, wrong thing -- a pair missing its last letters, an emergency line
      // missing its last number -- where a smaller one still says the right thing.
      // Widths are linear in the size, so one factor fits the line exactly; below the
      // reader's floor the sheet says so rather than printing it without a word.
      //
      // **A tab fits within the columns it is charged to.** `bandColumns` gives every
      // other column the band's height back, and those columns start higher by it; a
      // tab fitted to the whole width ran its type and its colour over their first
      // rows. So a tab that leaves a column uncovered is fitted to the columns it
      // covers, its colour's padding included, and set smaller where it has to be --
      // under the floor, the warning says so and a wider span is the remedy.
      const padX = size * 0.9;
      const covered = bandColumns(bandSpec, spec.geometry.columns);
      const room = span === 'full' || covered.size === spec.geometry.columns ? box.width
        : box.colX(Math.max(...covered)) + box.colWidth - box.colX(Math.min(...covered))
          - (fillColour ? padX * (span === 'center' ? 2 : 1) : 0);
      const set = natural > room ? size * room / natural : size;
      bandSmallest = Math.min(bandSmallest, set);
      const gap = set;
      // The corners at the edges, the middle in the middle of what they leave. **Of
      // what they leave, not of the face**: anchored at the page's midpoint, a centre
      // beside a long pair label on a phone card was set on top of it.
      const leftW = widthOf(left, set);
      const rightW = widthOf(right, set);
      const free = Math.max(0, box.width - leftW - rightW - gap * 2);
      /** @type {[import('../types.js').HeadPart[], number, 'start'|'end'|'mid'][]} */
      const placedHead = span === 'full'
        ? [
          [left, box.left, 'start'],
          [right, box.left + box.width, 'end'],
          [center, box.left + leftW + gap + free / 2, 'mid'],
        ]
        // **A tab rather than a rule across the face.** The three positions are
        // concatenated into one group at the chosen edge, bullet-joined as a single
        // position's slots already are, and given the whole width to fit in -- so a
        // reader who wants the furniture out of the way of the outer columns can put
        // it in one corner instead of spreading it over three.
        //
        // This used to add that the distinction was only where the content sits,
        // because "a tab still costs its line" across the whole face. It no longer
        // does: `bandColumns` charges the band to the columns its span actually
        // covers, so a `left` tab indents the first column and leaves the rest at
        // the paper's own margin. The old behaviour made three of the four options
        // indistinguishable from `across` -- the owner reported it twice -- because
        // the reserved strip spanned the face even though the ink did not.
        : [[
          groups[0],
          span === 'left' ? box.left
            : span === 'right' ? box.left + box.width
              : box.left + box.width / 2,
          span === 'left' ? 'start' : span === 'right' ? 'end' : 'mid',
        ]];

      // **The tab, drawn before the type that sits on it.**
      //
      // Flush with the page edge rather than with the content box, which is the
      // whole point of it: a card in a stack is identified by the colour showing
      // past the card in front, so a tab inset by the margin is a tab you cannot
      // see. It runs to the paper's edge on the side `span` names, and vertically as
      // far as `fillReach` asks -- `contentBox` has already taken the band's strip
      // out of the margin, and the rest of the margin was never a column's either,
      // so every one of the three reaches fills space the columns never had.
      //
      // `span: 'full'` gets the whole width, which is a bar rather than a tab and is
      // the right answer for someone who wants one: it is still a colour you can see
      // from the edge, just on both corners at once.
      if (fillColour) {
        const ink = placedHead.filter(([parts]) => parts.length);
        if (ink.length) {
          const spans = ink.map(([parts, anchor, align]) => {
            const total = widthOf(parts, set);
            const start = align === 'end' ? anchor - total
              : align === 'mid' ? anchor - total / 2 : anchor;
            return [start, start + total];
          });
          const from = Math.min(...spans.map(([a]) => a)) - padX;
          const to = Math.max(...spans.map(([, b]) => b)) + padX;
          // Bleed to the paper edge on whichever side the tab is anchored to, so the
          // colour reaches the corner. A centred tab has no edge to reach and keeps
          // its own width.
          const x0 = span === 'right' ? from : span === 'center' ? from : 0;
          const x1 = span === 'left' ? to : span === 'center' ? to : geometry.pageW;
          face.rects.unshift({
            x: Math.max(0, x0),
            y: strip.top,
            w: Math.min(geometry.pageW, x1) - Math.max(0, x0),
            h: strip.bottom - strip.top,
            fill: fillColour,
          });
          // The rail, in the lane outside the columns the span covers: the left one
          // for a left tab, the right one for a right tab, both for a bar across the
          // face, stopping a column gap short of the words. A centred tab has no outer
          // margin to run down -- the same reason it does not bleed sideways either --
          // so it keeps the corner and no rail.
          //
          // `frame` comes off each end, so the rail stops short of an ornamental
          // border rather than running under it: `contentBox` folds the frame's own
          // width into `box.left`, and without this the elven sheet's gold vine was
          // drawn down the middle of a saturated blue stripe. Zero wherever there is
          // no frame, which is every sheet but the elven one.
          if (reach === 'edge') {
            const gutter = geometry.columnGap;
            const rails = span === 'center' ? [] : [
              ...(span === 'right' ? [] : [[0, box.left - frame - gutter]]),
              ...(span === 'left' ? [] : [[box.left + box.width + frame + gutter, geometry.pageW]]),
            ];
            for (const [railFrom, railTo] of rails) {
              face.rects.unshift({
                x: railFrom,
                y: 0,
                w: railTo - railFrom,
                h: geometry.pageH,
                fill: fillColour,
              });
            }
          }
        }
      }

      for (const [parts, anchor, align] of placedHead) {
        if (!parts.length) continue;
        const total = widthOf(parts, set);
        let x = align === 'end' ? anchor - total : align === 'mid' ? anchor - total / 2 : anchor;
        for (const [i, part] of parts.entries()) {
          if (part.logo) {
            const h = logoSize(set);
            const before = i > 0 ? LOGO_AIR * set : 0;
            (face.paths ??= []).push(...logoMarks(x + before, y - (CAP_HEIGHT * set + h) / 2, h,
              spec.inkMode === 'mono' ? theme.colors.ink : null));
            x += h * LOGO_ASPECT + logoAir(parts, i) * set;
            continue;
          }
          const partStyle = styleOf(part, set);
          face.runs.push({
            text: part.text,
            x,
            y,
            // The resolved face, not the stack: a run's `fontId` keys the renderer's
            // face table, and a stack name is not in it.
            fontId: measurer.faceKey(partStyle),
            size: set,
            // Emphasis is carried by weight *and* ink: the band is set in the muted
            // grey, and a bold grey number at 5.2pt is not much louder than a plain
            // one, so an emphasised part takes the body colour too.
            //
            // Unless the band names a colour of its own, in which case that is the
            // whole band's and emphasis is left to the weight. Colour and emphasis are
            // separate questions -- "make the emergency number red" is not "make it
            // bold" -- and promoting a coloured part to ink would have thrown the
            // colour away exactly where it was asked for.
            fill: bandColour ?? (part.bold ? theme.colors.ink : theme.colors.muted),
            bold: part.bold,
            italic: false,
            dir: partStyle.dir,
          });
          x += measurer.width(part.text, partStyle);
        }
      }
    }
    // Behind everything, so it goes on the front of the list rather than the back.
    // Per face, not per sheet: a `sections` wash follows the sections that landed on
    // *this* face, which is the whole point of it.
    if (frame) {
      (face.paths ??= []).push(...elvenFrame(spec, face, box, band, theme.colors.ink));
    } else {
      const corners = cornerOrnaments(spec, face, box,
        spec.inkMode === 'mono' ? theme.colors.ink : theme.colors.roles.comm);
      if (corners.length) (face.paths ??= []).push(...corners);
      const gutters = gutterOrnaments(spec, box,
        spec.inkMode === 'mono' ? theme.colors.ink : theme.colors.roles.comm);
      if (gutters.length) (face.paths ??= []).push(...gutters);
    }
    // **The fold lines.** A dashed hairline in the rule colour down the middle of
    // each widened gutter, from the top margin to the bottom, on every face: a fold
    // is a fact about the paper, so every side has it.
    for (const x of box.folds) {
      let d = '';
      for (let y = box.top; y < box.top + box.height; y += 6) d += `M${x.toFixed(2)} ${y.toFixed(2)}L${x.toFixed(2)} ${Math.min(y + 3, box.top + box.height).toFixed(2)}`;
      (face.paths ??= []).push({ x: 0, y: 0, w: spec.geometry.pageW, h: spec.geometry.pageH, d, stroke: theme.colors.rule, strokeWidth: 0.5 });
    }
    // **Paper that is not white is painted.** The renderers assume white paper and
    // draw nothing for it; a theme whose paper is dark -- `dark` -- has to lay it down
    // itself, before the wash and the shading, or light ink prints on whatever is
    // behind the face. White paper still draws nothing, so nothing already rendered
    // changes by a byte.
    //
    // Paper, then the wash, then everything already on the face, in one call: put on
    // the front one after the other, the paper went in front of the wash and an
    // opaque page hid a tint or a gradient on every paper that is not white.
    face.rects.unshift(
      ...(theme.colors.paper.toUpperCase() !== '#FFFFFF'
        ? [{ x: 0, y: 0, w: spec.geometry.pageW, h: spec.geometry.pageH, fill: theme.colors.paper }] : []),
      ...backgroundRects({
        spec,
        theme,
        pageW: spec.geometry.pageW,
        pageH: spec.geometry.pageH,
        placed,
        regions: corpus.regions,
        languageRegions: (corpus.languages[spec.target]?.regions ?? '').split(';').filter(Boolean),
      }),
    );
    faceList.push(face);
  }

  const bandFloor = Number(corpus.scripts[corpus.languages[spec.source].script].min_size_pt)
    + Number(spec.paper.minSizeDelta);
  if (bandSmallest < bandFloor - 1e-6) {
    warnings.push({
      code: 'band-too-long',
      severity: 'warn',
      params: { size: bandSmallest.toFixed(1), floor: bandFloor.toFixed(1) },
      message: `A header or footer is set at ${bandSmallest.toFixed(1)}pt to fit its line, `
        + `under the ${bandFloor.toFixed(1)}pt this script reads at. Take an item out of `
        + 'it, or use a wider card.',
    });
  }

  if (autoFaces && !noFit && scale < COMFORT - 1e-6 && faces >= MAX_AUTO_FACES) {
    warnings.push({
      code: 'card-too-small',
      severity: 'warn',
      params: { faces },
      message: `Even ${faces} faces of this card leave the type near its smallest `
        + 'readable size. A larger card, or fewer sections, would read better.',
      fixes: findFixes(input, box, scaleFloor),
    });
  }

  // The last column with anything in it is where the content ran out, and every
  // column after it is empty. Neither is a layout failure -- a sheet's text does not
  // conveniently end on a column boundary -- so they are excluded. What remains is
  // the case worth reporting: a column in the middle that the breaker could not
  // fill, because the next block would not fit in what was left.
  const lastUsed = looseness.reduce(
    (last, _, bin) => ((broken.columns[bin] ?? []).length ? bin : last), -1,
  );
  const loose = looseness
    .filter((r, bin) => bin < lastUsed && r > box.height * LOOSE_FRACTION).length;
  if (loose && atoms.length) {
    warnings.push({
      code: 'loose-columns',
      severity: 'info',
      params: { count: loose },
      message: `${loose} column(s) could not be filled evenly. Try "Balance columns" `
        + 'to propose items that would take up the space.',
    });
  }

  return {
    pageW: geometry.pageW,
    pageH: geometry.pageH,
    faces: faceList,
    warnings,
    scale,
    looseness,
    geometry,
    bands: band,
  };
}

/** How far to look when searching for a geometry that would fit. */
const MAX_EXTRA_COLUMNS = 3;

/**
 * Remedies for content that will not fit, each verified to actually work rather
 * than merely suggested. Ordered by how little they disturb the sheet: more
 * columns first (same paper, denser look), then dropping the least important
 * sections. Adding faces is not offered while auto is on, because auto already
 * searched that.
 *
 * @param {SolveInput} input
 * @param {ReturnType<typeof contentBox>} box
 * @param {number} scaleFloor
 * @returns {import('../types.js').WarningFix[]}
 */
function findFixes(input, box, scaleFloor) {
  const { blocks, theme, spec, corpus, measurer, registry } = input;
  /** @type {import('../types.js').WarningFix[]} */ const fixes = [];

  /** @param {import('../types.js').Geometry} geometry */
  const fitsWith = (geometry) => {
    const candidate = { ...spec, geometry };
    const probeBox = contentBox(geometry, spec.paper,
      headBandPt({ ...input, spec: candidate }), elvenInset(candidate));
    if (probeBox.colWidth < 40 || probeBox.height < 40) return false;
    const atoms = buildAtoms({
      blocks, theme, spec: { ...spec, geometry }, corpus, measurer, registry,
      colWidth: probeBox.colWidth, scale: scaleFloor, withPaint: false,
    });
    const probeHeights = columnGeometry(
      { ...input, spec: candidate }, probeBox, geometry.faces, geometry.columns,
    ).heights;
    return !breakColumns(atoms, probeHeights, geometry.faces * geometry.columns).failure;
  };

  if (spec.autoFaces === false) {
    const step = faceStep(spec.geometry);
    for (let extra = step; extra <= MAX_AUTO_FACES; extra += step) {
      const faces = spec.geometry.faces + extra;
      if (!fitsWith({ ...spec.geometry, faces })) continue;
      fixes.push({
        code: 'useFaces',
        params: { faces, current: spec.geometry.faces },
        label: `Use ${faces} faces instead of ${spec.geometry.faces}`,
        patch: { geometry: { ...spec.geometry, faces } },
      });
      break;
    }
    fixes.push({ code: 'autoFaces', label: 'Let the page count follow the content', patch: { autoFaces: true } });
  }

  for (let extra = 1; extra <= MAX_EXTRA_COLUMNS; extra += 1) {
    const columns = spec.geometry.columns + extra;
    if (!fitsWith({ ...spec.geometry, columns })) continue;
    fixes.push({
      code: 'useColumns',
      params: { columns, current: spec.geometry.columns },
      label: `Use ${columns} columns instead of ${spec.geometry.columns}`,
      patch: { geometry: { ...spec.geometry, columns } },
    });
    break;
  }

  // Last resort: shed sections, least important first, until it fits. Reported as
  // a count so the reader knows the size of the concession before taking it.
  const ranked = [...corpus.sections]
    .filter((section) => blocks.some((b) => b.sectionId === section.section_id))
    .sort((a, b) => Number(a.importance) - Number(b.importance));
  /** @type {Record<string,boolean>} */ const dropped = {};
  for (const section of ranked) {
    dropped[section.section_id] = false;
    const kept = blocks.filter((b) => dropped[b.sectionId] !== false);
    // **Never offer to drop everything.** `breakColumns` treats no content as a valid
    // assignment -- every column empty and entirely slack, which is the right answer
    // for a sheet with nothing selected -- so a card too small to hold even one
    // section satisfied this loop's success test by shedding all of them, and the fix
    // it then offered emptied the sheet. A blank card is not a remedy for a full one.
    if (!kept.some((b) => b.kind === 'items')) break;
    const atoms = buildAtoms({
      blocks: kept, theme, spec, corpus, measurer, registry,
      colWidth: box.colWidth, scale: scaleFloor, withPaint: false,
    });
    const bins = spec.geometry.faces * spec.geometry.columns;
    const shedHeights = columnGeometry(
      input, box, spec.geometry.faces, spec.geometry.columns,
    ).heights;
    if (breakColumns(atoms, shedHeights, bins).failure) continue;
    const count = Object.keys(dropped).length;
    fixes.push({
      code: 'dropSections',
      params: { count },
      label: `Drop the ${count} least important ${count === 1 ? 'section' : 'sections'}`,
      patch: {
        selection: {
          sections: { ...spec.selection.sections, ...dropped },
          items: spec.selection.items,
        },
      },
    });
    break;
  }

  // A fix offered twice is a fix that looks broken.
  const seen = new Set();
  return fixes.filter((fix) => !seen.has(fix.label) && seen.add(fix.label));
}

/**
 * How many faces to use, and the type scale to use in them.
 *
 * Not simply the fewest that fit. Now that each field shrinks toward its own floor,
 * fewer faces is always achievable by making everything tiny, which is not what
 * anyone wants. So the search is anchored on the card's natural count -- two sheets
 * of photo paper is four faces -- and moves off it only for a reason:
 *
 *   - it gives up a pair only if the content still fits at full size, so losing
 *     paper never costs type size;
 *   - it takes a pair only when the content will not fit at all.
 *
 * That is what the reference sheets do by hand: both settled on four faces and let
 * the type find its own size, which for Japanese meant 4.4pt respellings.
 *
 * @param {(scale:number)=>import('./atoms.js').Atom[]} build
 * @param {ReturnType<typeof contentBox>} box
 * @param {import('../types.js').SheetSpec} spec
 * @param {number} scaleFloor
 * @returns {{faces:number, scale:number|null}}
 */
function solveFaces(build, box, spec, scaleFloor,
  /** @type {(faces:number)=>number[]} */ roomFor) {
  const columns = spec.geometry.columns;
  /** @param {number} faces @param {number} scale */
  const fitsAt = (faces, scale) => !breakColumns(
    build(scale), roomFor(faces), faces * columns,
  ).failure;
  /** @param {number} faces @param {number} [ceiling] */
  const fittedAt = (faces, ceiling) => autofit(build, roomFor(faces), faces * columns, scaleFloor, ceiling);
  /**
   * The fraction of the card the content leaves empty.
   *
   * `breakColumns` already reports the leftover height of each bin, so this is the
   * sum of those over the whole card's column height. Slack *before* glue, which is
   * the right measure here: the question is whether the paper is needed at all, not
   * how the space would be dressed if it were kept.
   * @param {number} faces @param {number} scale
   */
  const blankFraction = (faces, scale) => {
    const bins = faces * columns;
    const heights = roomFor(faces);
    const broken = breakColumns(build(scale), heights, bins);
    if (broken.failure) return 0;
    // Against the sum of the columns' own heights, not bins times one of them: with
    // a corner tab they differ, and dividing by the charged height would report
    // whitespace the taller columns never had.
    const room = heights.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0);
    return broken.slack.reduce((a, b) => a + b, 0) / room;
  };

  const anchor = Math.max(1, spec.geometry.faces || FACE_STEP);
  const step = faceStep(spec.geometry);
  let faces = anchor;

  // Give up paper only when it is free. The floor is one face, not one sheet: for
  // an even anchor the step lands on two either way, and for the phone's anchor of
  // one there is nothing to give back.
  while (faces - step >= 1 && fitsAt(faces - step, 1)) {
    faces -= step;
  }

  // **And give up paper the glue cannot fill.** The rule above only sheds a pair
  // when it costs nothing, which leaves the case it was not written for: a pack with
  // too little content for its anchor and too much for one pair less. Quenya was
  // the first -- 206 rows over four faces, fitted at the full nominal 1.00, and every
  // one of its sixteen columns carrying 82 to 137pt of slack the glue had no gaps
  // left to absorb. 1971pt in total, five and a half columns of blank card, and the
  // bottom third of every face empty.
  //
  // That is not the airiness `AUTO_SCALE_MAX` hands to the glue on purpose. The
  // per-gap ceilings exist so leftover space cannot open a canyon, and with thirteen
  // rows to a column there are simply not enough gaps: 13 x MAX_STRETCH_ROW is about
  // a third of what there was to absorb.
  //
  // Two gates, both ratios, and each blocks a different mistake -- see
  // `BLANK_GIVEBACK` and `KEEP_GIVEBACK`. What stops this becoming "minimise faces"
  // is the second: the anchor exists precisely because fewest-faces is always
  // reachable by making everything tiny, so a pair is only given back when keeping it
  // was buying almost no type size.
  while (faces - step >= 1) {
    const fitted = fittedAt(faces);
    if (fitted === null || blankFraction(faces, fitted) < BLANK_GIVEBACK) break;
    const smaller = fittedAt(faces - step);
    // A sheet pinned at the ceiling is not spending paper on type size, because it
    // has none left to spend it on -- so the proportional test is the wrong one and
    // `CEILING_GIVEBACK` says why.
    const worth = fitted >= AUTO_SCALE_MAX - 1e-9
      ? CEILING_GIVEBACK
      : fitted * KEEP_GIVEBACK;
    if (smaller === null || smaller < worth) break;
    faces -= step;
  }

  if (spec.scale > 0) {
    // An explicit type size is the reader's decision; only add paper if it is
    // needed to honour it.
    while (faces < MAX_AUTO_FACES && !fitsAt(faces, spec.scale)) faces += step;
    return { faces, scale: fitsAt(faces, spec.scale) ? spec.scale : null };
  }

  // **A sparse card is set larger, and one-sided if it must be.** See `SPARSE`.
  // One face first, because doubling the type on a card that is a quarter full
  // still leaves half of it blank; then the type grows into whatever is left.
  if (faces === FACE_STEP && fitsAt(1, 1) && blankFraction(faces, 1) > SPARSE) faces = 1;
  if (fitsAt(faces, 1) && blankFraction(faces, 1) > SPARSE) {
    return { faces, scale: fittedAt(faces, SCALE_MAX) };
  }

  // Otherwise take another pair while the type would still be squeezed.
  //
  // "The fitted scale is below COMFORT" and "COMFORT does not fit" are the same
  // statement, because the fitted scale is the largest one that fits and fitting
  // is monotone in scale. Testing the second is one measurement instead of a whole
  // search -- and it is a measurement at the *same* scale for every candidate face
  // count, so after the first it is free. That took the fully translated Japanese
  // sheet from 3.3s to well under a second.
  while (faces < MAX_AUTO_FACES && !fitsAt(faces, COMFORT)) faces += step;
  return { faces, scale: fittedAt(faces) };
}

/**
 * Largest type scale whose content still fits the requested faces.
 *
 * Column widths are fixed while type grows, so content height rises roughly with
 * the square of the scale. That gives a good analytic first guess, and the search
 * only has to bracket around it -- which matters because each probe re-measures
 * and re-breaks the whole sheet.
 * @param {(scale:number)=>import('./atoms.js').Atom[]} build
 * @param {number|number[]} height @param {number} bins @param {number} scaleFloor
 * @param {number} [ceiling]  the most the type may grow; the theme's own size unless the card is sparse
 * @returns {number|null}
 */
function autofit(build, height, bins, scaleFloor, ceiling = AUTO_SCALE_MAX) {
  const snap = (/** @type {number} */ s) => Math.round(s / SCALE_STEP) * SCALE_STEP;
  const clamp = (/** @type {number} */ s) => snap(
    Math.min(ceiling, Math.max(scaleFloor, s)),
  );
  const fits = (/** @type {number} */ scale) => !breakColumns(build(scale), height, bins).failure;

  const atoms = build(1);
  const natural = atoms.reduce((sum, a, i) => sum + a.height + (i ? a.gapBefore.natural : 0), 0);
  // The starting guess needs total room rather than one column's height, which
  // with a corner tab are no longer the same number.
  const room = Array.isArray(height)
    ? height.reduce((a, b) => a + b, 0)
    : height * bins;
  const guess = clamp(Math.sqrt(room / Math.max(1, natural)));

  let lo = scaleFloor;
  let hi = ceiling;
  if (fits(guess)) {
    lo = guess;
    hi = clamp(guess * 1.25);
    if (fits(hi)) return hi === ceiling ? ceiling : hi;
  } else {
    hi = guess;
    lo = clamp(guess * 0.8);
    if (!fits(lo)) {
      if (!fits(scaleFloor)) return null;
      lo = scaleFloor;
    }
  }

  for (let i = 0; i < AUTOFIT_STEPS; i += 1) {
    const mid = snap((lo + hi) / 2);
    if (mid <= lo || mid >= hi) break;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}
