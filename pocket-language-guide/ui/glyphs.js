// Little inline-SVG diagrams for the settings panels.
//
// A choice between four page shapes, or between three row spacings, is a shape
// question, and a dropdown of words makes the reader translate words back into
// shapes. These draw the thing instead.
//
// Each glyph keeps a short caption underneath. Icon-only would be worse here: a
// 3-column A6 and a 3-column 4x6 differ only in proportion, and nobody should have
// to hover to find out which is which.

import { swatchRow } from './chips.js';
import { nextIndex } from './keys.js';
import { PERCENT_FIRST, regionName, t, uiLanguage } from './i18n.js';
import { PRIORITY_STEPS } from '../core/pack.js';

const NS = 'http://www.w3.org/2000/svg';

/** @param {string} tag @param {Record<string,string|number>} attrs */
function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/**
 * Half the widest stroke any glyph draws, so the viewBox can bleed by that much.
 * A rect drawn flush to the box edge is centred on the path: without the bleed its
 * outer half fell outside the viewBox and the 7x5in card lost its right border.
 */
const BLEED = 0.6;

/** @param {number} w @param {number} h */
function frame(w, h) {
  const svg = svgEl('svg', {
    viewBox: `${-BLEED} ${-BLEED} ${w + BLEED * 2} ${h + BLEED * 2}`,
    width: w, height: h, 'aria-hidden': 'true', class: 'glyph',
  });
  return svg;
}

/**
 * A page at its true proportions, with its columns drawn in. Communicates the
 * aspect ratio and the column count in one mark.
 * @param {{pageW:number, pageH:number, columns:number, box?:number}} spec
 */
export function pageGlyph({ pageW, pageH, columns, box = 30 }) {
  const scale = Math.min(box / pageW, box / pageH);
  const w = Math.max(8, pageW * scale);
  const h = Math.max(8, pageH * scale);
  const svg = frame(box, box);
  const x0 = (box - w) / 2;
  const y0 = (box - h) / 2;
  svg.append(svgEl('rect', {
    x: x0, y: y0, width: w, height: h, rx: 1.5, class: 'g-page',
  }));

  const inset = Math.min(2, w * 0.09);
  const usable = w - inset * 2;
  const gap = columns > 1 ? Math.min(1.4, usable * 0.06) : 0;
  const colW = (usable - gap * (columns - 1)) / columns;
  for (let i = 0; i < columns; i += 1) {
    svg.append(svgEl('rect', {
      x: x0 + inset + i * (colW + gap),
      y: y0 + inset,
      width: Math.max(0.8, colW),
      height: Math.max(2, h - inset * 2),
      class: 'g-col',
    }));
  }
  return svg;
}

/**
 * The card-size ladder: one option per geometry preset, at true proportions.
 *
 * Shared because both panels that offer it built the list themselves and only one
 * honoured a preset's `captionKey` -- so the credit-card and phone cards, the two
 * whose names are descriptions rather than dimensions, read in English on the
 * export page whatever language the rest of it was in.
 * @param {Record<string, any>} geometry  `presets.geometry`
 */
export function cardOptions(geometry) {
  // A named phone model is a sub-option of "Phone screen" rather than a card size
  // of its own: six near-identical tall rectangles in the top-level control would
  // bury the five paper sizes it exists to choose between.
  return Object.entries(geometry).filter(([, g]) => !g.model).map(([id, g]) => ({
    value: id,
    caption: g.captionKey
      ? t(g.captionKey)
      : g.name.split('·')[0].trim().replace(/landscape|portrait/g, '').trim(),
    title: g.name,
    glyph: pageGlyph({ pageW: g.pageW, pageH: g.pageH, columns: g.columns }),
  }));
}

/** How many faces, as that many little pages. 0 draws the auto case.
 * @param {number} count */
export function facesGlyph(count) {
  const box = 30;
  const svg = frame(box, box);
  if (count <= 0) {
    // Two pages and a plus meaning "and as many more as it takes". The plus used to
    // be drawn across the second page; it now sits in its own column to the right.
    svg.append(svgEl('rect', { x: 2, y: 7, width: 9, height: 16, rx: 1, class: 'g-page' }));
    svg.append(svgEl('rect', { x: 12.5, y: 7, width: 9, height: 16, rx: 1, class: 'g-page' }));
    svg.append(svgEl('path', { d: 'M23.5 15 h5 M26 12.5 v5', class: 'g-bracket' }));
    return svg;
  }
  const shown = Math.min(count, 6);
  const cols = shown <= 2 ? shown : Math.ceil(shown / 2);
  const rows = shown <= 2 ? 1 : 2;
  const overflow = count > shown;
  // A "+2" needs its own strip. It used to be placed over the bottom-right page,
  // which put digits on top of the drawing at every count above six.
  const bottom = overflow ? 9 : 4;
  const cw = (box - 4 - (cols - 1) * 2) / cols;
  const ch = (box - 4 - bottom - (rows - 1) * 2) / rows;
  for (let i = 0; i < shown; i += 1) {
    svg.append(svgEl('rect', {
      x: 2 + (i % cols) * (cw + 2),
      y: 4 + Math.floor(i / cols) * (ch + 2),
      width: cw, height: ch, rx: 1, class: 'g-page',
    }));
  }
  if (overflow) {
    const label = svgEl('text', { x: box / 2, y: box - 1, class: 'g-count' });
    label.textContent = `+${count - shown}`;
    svg.append(label);
  }
  return svg;
}

/**
 * Points of extra breathing room around every text element, at nominal type size.
 *
 * `Tight` is 0, which reproduces the hand-built LaTeX original exactly -- its
 * padding really is almost nil, with consecutive rows held apart by a 0.22pt rule
 * alone. That reads as cramped anywhere the original's density is not the point,
 * so the default is the airy setting instead.
 *
 * There were five steps here, and the middle two are gone: 0.5 and 0.9 both sat
 * close enough to `Tight` that no one would choose them once the default moved
 * up, and the slider under the presets still reaches any value between them.
 *
 * Carries a caption *key* rather than a caption: this is module scope, evaluated
 * before any catalogue is loaded, so the words are looked up where the option is
 * built.
 */
export const PADDING_CHOICES = [
  { value: 0, captionKey: 'format.padding.tight' },
  { value: 1.4, captionKey: 'format.padding.normal' },
  { value: 2.0, captionKey: 'format.padding.extra' },
];


/**
 * Breathing room, drawn as the gap between rows. Index-matched to
 * PADDING_CHOICES above.
 * @param {number} level
 */
export function paddingGlyph(level) {
  const box = 30;
  const svg = frame(box, box);
  const gap = [0.8, 4.4, 6][level];
  const barH = 2.4;
  const pitch = barH + gap;
  const count = Math.max(2, Math.floor((box - 4) / pitch));
  const total = count * pitch - gap;
  let y = (box - total) / 2;
  for (let i = 0; i < count; i += 1) {
    svg.append(svgEl('rect', { x: 4, y, width: 14, height: barH, rx: 0.8, class: 'g-ink' }));
    svg.append(svgEl('rect', { x: 20, y, width: 6, height: barH, rx: 0.8, class: 'g-ink faint' }));
    y += pitch;
  }
  return svg;
}

/**
 * The priority ladder's words. The thresholds themselves are `PRIORITY_STEPS` in
 * `core/pack.js`, where the measurement that chose them is written down: each is
 * the largest cut in the corpus that still fills a real card, and the top one is
 * the set that fits a single phone face.
 *
 * Carries caption *keys*, like PADDING_CHOICES above and for the same reason.
 */
const PRIORITY_CHOICES = [
  { value: PRIORITY_STEPS.all, captionKey: 'format.priority.all' },
  { value: PRIORITY_STEPS.wide, captionKey: 'format.priority.wide' },
  { value: PRIORITY_STEPS.core, captionKey: 'format.priority.core' },
  { value: PRIORITY_STEPS.essential, captionKey: 'format.priority.essential' },
  { value: PRIORITY_STEPS.minimum, captionKey: 'format.priority.minimum' },
];

/**
 * The priority ladder's options: the words, the drawing, and how many phrases each
 * step keeps. Shared by the two panels that offer it, which need the same four
 * options and differ only in whether a Custom segment follows them.
 *
 * The count goes in the tooltip because `Core` cannot say how much that is and the
 * number is what a reader wants -- counted off the corpus rather than written into
 * the catalogue, so it stays true as the bank grows.
 * @param {Record<string, Record<string,string>>} concepts  `corpus.concepts`
 */
export function priorityOptions(concepts) {
  const all = Object.values(concepts);
  return PRIORITY_CHOICES.map((step, i) => ({
    value: step.value,
    caption: t(step.captionKey),
    title: t('format.priorityTitle', {
      count: all.filter((c) => Number(c.importance) >= step.value).length,
      total: all.length,
    }),
    glyph: priorityGlyph(i),
  }));
}

/**
 * A priority step, drawn as the ranked corpus with the kept part inked and a cut
 * where the rest begins.
 *
 * Bars rather than words, and bars rather than *text*: unlike the column toggles --
 * where the question is what lands in a column and the answer is best given in the
 * column's own words -- this question is only how far down the list to go, and a
 * sample phrase would say nothing about depth. Index-matched to PRIORITY_CHOICES,
 * as `paddingGlyph` is to PADDING_CHOICES, because the steps are qualitative: the
 * corpus is steep enough that drawing the share it keeps would put three of the
 * four glyphs within one bar of each other.
 * @param {number} level
 */
function priorityGlyph(level) {
  const box = 30;
  const svg = frame(box, box);
  const bars = 8;
  const kept = [8, 6, 4, 2, 1][level] ?? bars;
  svg.append(svgEl('rect', { x: 1, y: 2, width: box - 2, height: box - 4, rx: 1.5, class: 'g-page' }));
  const pitch = (box - 8) / bars;
  for (let i = 0; i < bars; i += 1) {
    // Widths taper down the list, so the glyph reads as a ranking rather than as a
    // stack of equal rows.
    svg.append(svgEl('rect', {
      x: 4,
      y: 5 + i * pitch,
      width: 22 - i * 1.9,
      height: 1.8,
      rx: 0.7,
      class: i < kept ? 'g-ink' : 'g-ink faint',
    }));
  }
  if (kept < bars) {
    const y = 5 + kept * pitch - pitch / 2 + 0.9;
    svg.append(svgEl('path', { d: `M2 ${y.toFixed(2)} H28`, class: 'g-cut' }));
  }
  return svg;
}

/**
 * What the ink modes actually give up: colour, then shading, then both.
 * @param {'full'|'low-ink'|'mono'} mode @param {string[]} roles
 */
export function inkGlyph(mode, roles) {
  const box = 30;
  const svg = frame(box, box);
  const rows = 3;
  for (let i = 0; i < rows; i += 1) {
    const y = 5 + i * 7;
    if (mode === 'full' && i % 2 === 1) {
      svg.append(svgEl('rect', { x: 3, y: y - 1.5, width: 24, height: 6.5, class: 'g-shade' }));
    }
    svg.append(svgEl('rect', {
      x: 3, y: y - 1.5, width: 1.8, height: 6.5,
      fill: mode === 'mono' ? '#111820' : roles[i % roles.length],
    }));
    svg.append(svgEl('rect', { x: 7, y, width: 13, height: 2.4, rx: 0.8, class: 'g-ink' }));
    svg.append(svgEl('rect', { x: 21, y, width: 6, height: 2.4, rx: 0.8, class: 'g-ink faint' }));
  }
  return svg;
}

/** The palette itself. @param {string[]} roles */
export function paletteGlyph(roles) {
  const box = 30;
  const svg = frame(box, box);
  const size = 9;
  roles.slice(0, 5).forEach((hex, i) => {
    const x = 2 + (i % 3) * (size + 1.5);
    const y = 4 + Math.floor(i / 3) * (size + 1.5);
    svg.append(svgEl('rect', { x, y, width: size, height: size, rx: 1.5, fill: hex }));
  });
  return svg;
}

/**
 * An item's own sub-grid: which cells carry text and where they sit. This is the
 * arrangement control, so it has to show arrangement rather than name it.
 * @param {{rows:number, cols:number, cells:{row:number, col:number, align:string, minor?:boolean}[]}} shape
 */
export function itemGlyph(shape) {
  const box = 30;
  const svg = frame(box, box);
  svg.append(svgEl('rect', { x: 1, y: 4, width: box - 2, height: box - 8, rx: 1.5, class: 'g-page' }));
  svg.append(svgEl('rect', { x: 1, y: 4, width: 1.6, height: box - 8, class: 'g-accent' }));

  const padX = 3.4;
  // Rows share the full inner height rather than a fixed cell height, so the
  // one-per-line shape -- four or five rows where the others have one or two --
  // does not end up as a stack of hairlines too close together to read as separate
  // lines. Bars thin as the count grows, but the gaps between them stay visible.
  const inner = box - 11;
  const cellH = inner / shape.rows;
  const barH = Math.max(1.4, Math.min(2.8, cellH * 0.55));
  const padY = 5.5;
  const cellW = (box - 2 - padX * 2) / shape.cols;
  for (const cell of shape.cells) {
    const thin = cell.minor ? 0.7 : 1;
    const w = cellW * (cell.minor ? 0.62 : 0.86);
    const x = cell.align === 'end'
      ? padX + (cell.col + 1) * cellW - w
      : cell.align === 'center'
        ? padX + cell.col * cellW + (cellW - w) / 2
        : padX + cell.col * cellW;
    const h = Math.max(1.2, barH * thin);
    svg.append(svgEl('rect', {
      x,
      y: padY + cell.row * cellH + (cellH - h) / 2,
      width: Math.max(2, w),
      height: h,
      rx: Math.min(0.8, h / 2),
      class: cell.minor ? 'g-ink faint' : 'g-ink',
    }));
  }
  return svg;
}

/**
 * Type size: a letter drawn at the actual relative size, with the auto option
 * showing it snapped to the page.
 * @param {number} scale  0 means fit to the page
 */
export function typeGlyph(scale) {
  const box = 30;
  const svg = frame(box, box);
  svg.append(svgEl('rect', { x: 5, y: 3, width: 20, height: 24, rx: 1.5, class: 'g-page' }));
  const size = scale === 0 ? 17 : 10 * scale + 4;
  const letter = svgEl('text', {
    x: box / 2, y: 15 + size * 0.36, 'font-size': size, class: 'g-letter',
  });
  letter.textContent = 'A';
  svg.append(letter);
  if (scale === 0) {
    // Corner brackets: the type is sized to the page rather than chosen.
    svg.append(svgEl('path', {
      d: 'M7 6 h3 M7 6 v3 M23 6 h-3 M23 6 v3 M7 24 h3 M7 24 v-3 M23 24 h-3 M23 24 v-3',
      class: 'g-bracket',
    }));
  }
  return svg;
}

/**
 * A typeface, shown by drawing in it. `family` is a CSS font-family that must
 * already be loaded, so the sample is the real face rather than an impression of it.
 * @param {string} family
 */
export function typefaceGlyph(family) {
  const box = 30;
  const svg = frame(box, box);
  const sample = svgEl('text', {
    x: box / 2, y: 21, 'font-size': 17, 'font-family': family, class: 'g-sample',
  });
  sample.textContent = 'Aa';
  svg.append(sample);
  return svg;
}

/**
 * Export resolution, as a checkerboard whose cells get smaller.
 *
 * **A checkerboard rather than a grid of dots**, which is what this was: dots with
 * gaps between them lose contrast as they shrink, so at 600dpi the step was 2 and the
 * dot 1, and the glyph read as a single field of grey rather than as a fine grain. A
 * checkerboard covers half its area at every density, so the three glyphs differ only
 * in cell size — which is the one thing they are meant to say — and none of them turns
 * to mush. It is also the idiom every image editor uses for the same quantity.
 *
 * An even number of cells across, so opposite corners agree and the pattern reads as
 * a grid rather than as a diagonal.
 * @param {number} dpi
 */
export function dpiGlyph(dpi) {
  const box = 30;
  const svg = frame(box, box);
  svg.append(svgEl('rect', { x: 5, y: 4, width: 20, height: 22, rx: 1.5, class: 'g-page' }));
  const cells = dpi >= 600 ? 8 : dpi >= 300 ? 4 : 2;
  const w = 16 / cells;
  const h = 18 / cells;
  for (let i = 0; i < cells; i += 1) {
    for (let j = 0; j < cells; j += 1) {
      if ((i + j) % 2 !== 0) continue;
      svg.append(svgEl('rect', {
        x: 7 + i * w, y: 6 + j * h, width: w, height: h, class: 'g-ink faint',
      }));
    }
  }
  return svg;
}

/** A sheet left whole, cut down the middle, or folded there.
 * @param {''|'cut'|'fold'} finish */
export function finishGlyph(finish) {
  const box = 30;
  const svg = frame(box, box);
  svg.append(svgEl('rect', { x: 2, y: 8, width: 26, height: 15, rx: 1.5, class: 'g-page' }));
  for (let i = 0; i < 4; i += 1) {
    svg.append(svgEl('rect', { x: 4 + i * 6.2, y: 10, width: 4.6, height: 11, class: 'g-col' }));
  }
  // A cut runs clear through the sheet; a fold is the same line marked only at the
  // edges, which is also exactly where `foldMarks` prints it. The two glyphs differ
  // the way the operations do.
  if (finish === 'cut') svg.append(svgEl('path', { d: 'M15 5V26', class: 'g-cut' }));
  if (finish === 'fold') {
    svg.append(svgEl('path', { d: 'M15 5V9', class: 'g-cut' }));
    svg.append(svgEl('path', { d: 'M15 22V26', class: 'g-cut' }));
  }
  return svg;
}

/** Which way the back of the sheet comes out: upright, or inverted.
 * @param {'short-edge'|'long-edge'} flip */
export function flipGlyph(flip) {
  const box = 30;
  const svg = frame(box, box);
  svg.append(svgEl('rect', { x: 2, y: 8, width: 26, height: 15, rx: 1.5, class: 'g-page' }));
  for (let i = 0; i < 4; i += 1) {
    svg.append(svgEl('rect', { x: 4 + i * 6.2, y: 10, width: 4.6, height: 11, class: 'g-col' }));
  }
  svg.append(svgEl('path', {
    d: flip === 'long-edge' ? 'M20.5 19 L23.5 19 L22 15.5 Z' : 'M20.5 12 L23.5 12 L22 15.5 Z',
    class: 'g-mark',
  }));
  return svg;
}

/**
 * Which cell of an entry a field occupies, so the "columns shown" checkboxes can
 * say where each one lands rather than only naming it.
 *
 * The two stacks match `core/solve/arrange.js`: the target language's own writing
 * and its pronunciation run down the left, the reader's language answers down the
 * right, and the accent rule marks the left edge as it does on the sheet.
 */
const FIELD_ROWS = {
  script: [0, 0], script_alt: [0, 1], roman: [0, 2], ipa: [0, 3],
  gloss: [1, 0], literal: [1, 1], respell: [1, 2],
};

/**
 * One real entry from the pair being edited, for the column glyphs to draw.
 * @typedef {Object} FieldSample
 * @property {Partial<Record<string,string>>} values  field id -> that row's own cell
 * @property {string} targetFamily  CSS family for the target's script
 * @property {string} sourceFamily  CSS family for the reader's script
 * @property {string} latinFamily   romanisation and IPA are Latin either way
 */

/**
 * Which face draws each field, mirroring `FIELD_SIDE` in `core/fonts.js`. It is
 * not the same as which *stack* of the entry a field sits in: romanisation runs
 * down the target's side of the row and is set in Latin regardless.
 */
const FIELD_FACE = {
  script: 'target', script_alt: 'target', literal: 'target',
  roman: 'latin', ipa: 'latin',
  gloss: 'source', respell: 'source',
};

const FIELD_W = 86;
const FIELD_H = 34;

/**
 * A column toggle, drawn as the entry it controls with that column's own words in
 * it.
 *
 * These were abstract bars, and a picture of where a column lands says less than
 * the column's own text: someone deciding whether to print romanisation wants to
 * see the romanisation, in the face it will be set in. So the chosen field is
 * drawn from a real row of the current pair and the other six stay as faint rules,
 * which keeps the "where does this land" reading the bars had.
 *
 * A field the corpus has nothing for draws an empty dashed rule instead of text.
 * That is the honest answer and the one nothing else in the interface gave: the
 * `ipa` column is empty in every language, and its toggle looked exactly as
 * substantial as the ones that work.
 *
 * @param {keyof typeof FIELD_ROWS} field
 * @param {FieldSample} [sample]
 */
export function fieldGlyph(field, sample) {
  const svg = frame(FIELD_W, FIELD_H);
  const [side, row] = FIELD_ROWS[field];
  const colW = (FIELD_W - 10) / 2 - 2;
  const left = side === 0 ? 5 : FIELD_W - 3 - colW;
  /** @param {number} r */
  const lineY = (r) => 7 + r * 7;

  // The accent rule down the left edge of every entry on the sheet.
  svg.append(svgEl('rect', { x: 1, y: 3, width: 1.6, height: FIELD_H - 6, class: 'g-ink faint' }));

  // One faint counterpart on the other side of the row, and nothing else. Six of
  // them read as an entry, but they also crowded the one thing the glyph is for --
  // the column's own words -- into a third of the box. The single bar is enough to
  // say which half of the entry this column lands in.
  const otherW = colW * (row === 0 ? 1 : 0.72);
  svg.append(svgEl('rect', {
    x: side === 0 ? FIELD_W - 3 - otherW : 5,
    y: lineY(row), width: otherW, height: row === 0 ? 2.6 : 1.9,
    rx: 0.8, class: 'g-ink faint',
  }));

  const text = (sample?.values?.[field] ?? '').trim();
  if (!text) {
    const w = colW * 0.72;
    svg.append(svgEl('line', {
      x1: side === 0 ? 5 : FIELD_W - 3 - w,
      x2: side === 0 ? 5 + w : FIELD_W - 3,
      y1: lineY(row) + 1, y2: lineY(row) + 1,
      class: 'g-accent-line', 'stroke-dasharray': '2.2 1.8',
    }));
    return svg;
  }

  // Clipped to its own column, so a long cell cannot spill into the other stack.
  const clipId = `fg-${field}`;
  const clip = svgEl('clipPath', { id: clipId });
  clip.append(svgEl('rect', { x: left, y: 0, width: colW, height: FIELD_H }));
  svg.append(clip);

  const node = svgEl('text', {
    x: side === 0 ? left : left + colW,
    y: lineY(row) + (row === 0 ? 7.4 : 6.4),
    'font-size': row === 0 ? 10.5 : 9,
    'font-family': {
      target: sample?.targetFamily, latin: sample?.latinFamily, source: sample?.sourceFamily,
    }[FIELD_FACE[field]] ?? 'inherit',
    'font-weight': row === 0 ? '700' : '400',
    'font-style': field === 'roman' || field === 'respell' ? 'italic' : 'normal',
    'text-anchor': side === 0 ? 'start' : 'end',
    'clip-path': `url(#${clipId})`,
    class: 'g-accent-text',
  });
  node.textContent = text;
  svg.append(node);
  return svg;
}

/**
 * Write a segment's caption.
 *
 * The words go in twice: as the caption, and in `data-text`, which `style.css` sets
 * again unseen and with no height in the bold a chosen caption takes. So every
 * caption is already as wide as its bold, and choosing a segment cannot widen it --
 * "Phone screen" grew ten pixels in bold, and in a full row that was enough to push
 * the last segment onto a line of its own.
 * @param {Element} caption @param {string} text
 */
export function setCaption(caption, text) {
  caption.textContent = text;
  /** @type {HTMLElement} */ (caption).dataset.text = text;
}

/**
 * One glyph button: the icon, the caption underneath, and an optional tooltip.
 * Shared by the radio group and the multi-select group below, which differ only in
 * their ARIA role and in whether choosing one clears the others.
 *
 * `sub` is a second line under the caption, for a fact about the option that the
 * reader needs in order to choose between them rather than a name for it. Only the
 * phone models use it, and they need it: the whole difference between one phone and
 * the next here is its aspect ratio, so a list of model names with the ratios hidden
 * in the tooltips is a list you cannot choose from.
 * @param {{caption:string, sub?:string, glyph:SVGElement, title?:string}} option
 * @param {string} role
 */
function glyphButton(option, role) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'segment';
  button.setAttribute('role', role);
  if (option.title) button.title = option.title;
  button.append(option.glyph);
  const caption = document.createElement('span');
  caption.className = 'segment-caption';
  setCaption(caption, option.caption);
  button.append(caption);
  if (option.sub) {
    const sub = document.createElement('span');
    sub.className = 'segment-sub';
    sub.textContent = option.sub;
    button.append(sub);
  }
  return button;
}

/**
 * A group of glyph buttons where any number can be on. Used for the fields an
 * entry shows, which were a column of bare checkboxes -- the one control in the
 * panel that named a thing instead of drawing it.
 * @template T
 * @param {Object} config
 * @param {string} config.label
 * @param {{value:T, caption:string, glyph:SVGElement, title?:string}[]} config.options
 * @param {T[]} config.values
 * @param {(values:T[])=>void} config.onChange
 */
export function toggles({ label, options, values, onChange }) {
  const group = document.createElement('div');
  group.className = 'segmented';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);

  /** @type {Set<T>} */ let on = new Set(values);
  /** @type {{value:T, button:HTMLButtonElement}[]} */ const items = [];
  for (const option of options) {
    const button = glyphButton(option, 'checkbox');
    button.addEventListener('click', () => {
      if (on.has(option.value)) on.delete(option.value);
      else on.add(option.value);
      paint();
      onChange(options.filter((o) => on.has(o.value)).map((o) => o.value));
    });
    items.push({ value: option.value, button });
    group.append(button);
  }

  function paint() {
    for (const { value, button } of items) {
      button.classList.toggle('current', on.has(value));
      button.setAttribute('aria-checked', String(on.has(value)));
    }
  }
  paint();

  return {
    group,
    /** @param {T[]} next */
    select(next) {
      on = new Set(next);
      paint();
    },
  };
}

/**
 * A radio group of glyph buttons. Returns the group element plus a setter so the
 * caller can reflect state changes made elsewhere.
 * @template T
 * @param {Object} config
 * @param {string} config.label
 * @param {{value:T, caption:string, sub?:string, glyph:SVGElement, title?:string}[]} config.options
 * @param {T} config.value
 * @param {(value:T)=>void} config.onChange
 */
export function segmented({ label, options, value, onChange }) {
  const group = document.createElement('div');
  group.className = 'segmented';
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', label);

  /** @type {{value:T, button:HTMLButtonElement}[]} */ const items = [];
  for (const option of options) {
    const button = glyphButton(option, 'radio');
    button.addEventListener('click', () => {
      select(option.value);
      onChange(option.value);
    });
    items.push({ value: option.value, button });
    group.append(button);
  }

  // The radiogroup contract: one tab stop for the group, and arrows move focus and
  // the selection together so every option is one keypress away. Space and Enter
  // need nothing here -- they already fire the buttons' own click.
  group.addEventListener('keydown', (event) => {
    const from = items.findIndex((item) => item.button === event.target);
    const to = from < 0 ? -1 : nextIndex(event.key, from, items.length);
    if (to < 0) return;
    event.preventDefault();
    select(items[to].value);
    items[to].button.focus();
    onChange(items[to].value);
  });

  /** @param {T} next */
  function select(next) {
    let matched = false;
    for (const { value: key, button } of items) {
      const on = key === next;
      matched ||= on;
      button.classList.toggle('current', on);
      button.setAttribute('aria-checked', String(on));
      button.tabIndex = on ? 0 : -1;
    }
    // A value outside the options -- a custom geometry matching no card preset --
    // would otherwise leave every option at -1 and drop the whole group out of the
    // tab order. An empty radiogroup still has to be reachable, so the first
    // option holds the stop.
    if (!matched && items.length) items[0].button.tabIndex = 0;
  }
  select(value);

  return { group, select };
}

/** A slider, for the Custom segment: the control it opens, drawn small. */
export function customGlyph() {
  const box = 30;
  const svg = frame(box, box);
  svg.append(svgEl('path', { d: 'M4 11 h22', class: 'g-bracket' }));
  svg.append(svgEl('path', { d: 'M4 20 h22', class: 'g-bracket' }));
  svg.append(svgEl('rect', { x: 9, y: 7.5, width: 3.4, height: 7, rx: 1.2, class: 'g-ink' }));
  svg.append(svgEl('rect', { x: 18, y: 16.5, width: 3.4, height: 7, rx: 1.2, class: 'g-ink' }));
  return svg;
}

/**
 * A segmented control with a Custom option that opens a numeric entry.
 *
 * The presets cover what most people want, but they are a ladder somebody else
 * chose: four columns and six faces are opinions, not limits. Custom reveals a
 * slider paired with a number box -- the slider to feel the range, the box to type
 * or step an exact value -- and the two stay in step with each other.
 *
 * Choosing a value that happens to match a preset selects that preset instead, so
 * the control never shows Custom for something the ladder already names.
 *
 * @param {Object} config
 * @param {string} config.label
 * @param {{value:number, caption:string, glyph:SVGElement, title?:string}[]} config.options
 * @param {number} config.value
 * @param {(value:number)=>void} config.onChange
 * @param {string} config.customCaption
 * @param {SVGElement} config.customGlyph
 * @param {number} config.min
 * @param {number} config.max
 * @param {number} config.step
 * @param {string} [config.unit]        shown after the number box
 * @param {(value:number)=>number} [config.snap] round a typed value to a legal one
 */
export function numericChoice(config) {
  const {
    label, options, value, onChange, customCaption, customGlyph,
    min, max, step, unit, snap = (/** @type {number} */ v) => v,
  } = config;

  const isPreset = (/** @type {number} */ v) => options.some((o) => o.value === v);
  const CUSTOM = Symbol('custom');

  const panel = document.createElement('div');
  panel.className = 'numeric-custom';
  panel.hidden = isPreset(value);

  const range = document.createElement('input');
  range.type = 'range';
  range.min = String(min);
  range.max = String(max);
  range.step = String(step);
  range.setAttribute('aria-label', label);

  const box = document.createElement('input');
  box.type = 'number';
  box.min = String(min);
  box.max = String(max);
  box.step = String(step);
  box.className = 'numeric-box';
  box.setAttribute('aria-label', label);

  panel.append(range, box);
  if (unit) {
    const suffix = document.createElement('span');
    suffix.className = 'numeric-unit';
    suffix.textContent = unit;
    panel.append(suffix);
  }

  /** @type {{ group: HTMLElement, select: (v: number|symbol) => void }} */
  let control;

  /** @param {number} next @param {boolean} fromBox */
  function commit(next, fromBox) {
    const clamped = Math.min(max, Math.max(min, snap(next)));
    range.value = String(clamped);
    if (!fromBox) box.value = String(clamped);
    // A custom value that lands on a preset should light that preset up.
    control.select(isPreset(clamped) ? clamped : CUSTOM);
    panel.hidden = isPreset(clamped);
    onChange(clamped);
  }

  range.addEventListener('input', () => commit(Number(range.value), false));
  box.addEventListener('change', () => commit(Number(box.value), false));

  control = segmented({
    label,
    value: isPreset(value) ? value : CUSTOM,
    options: [
      ...options,
      { value: CUSTOM, caption: customCaption, glyph: customGlyph, title: customCaption },
    ],
    onChange: (chosen) => {
      if (chosen !== CUSTOM) {
        panel.hidden = true;
        // The custom field follows a preset, so opening Custom later starts from it
        // rather than from the value before -- one step from 600 is not 150 + 1.
        range.value = String(Math.min(max, Math.max(min, /** @type {number} */ (chosen))));
        box.value = String(chosen);
        onChange(/** @type {number} */ (chosen));
        return;
      }
      // Opening Custom must not change the sheet: it starts from where you are.
      panel.hidden = false;
      box.focus();
    },
  });

  range.value = String(Math.min(max, Math.max(min, value)));
  box.value = String(value);

  const wrap = document.createElement('div');
  wrap.append(control.group, panel);
  return {
    group: wrap,
    /** @param {number} next */
    select(next) {
      control.select(isPreset(next) ? next : CUSTOM);
      panel.hidden = isPreset(next);
      range.value = String(Math.min(max, Math.max(min, next)));
      box.value = String(next);
    },
  };
}

/**
 * A labelled block wrapping any control, with a (?) at the end of its heading where
 * the control explains itself (`helpTip` in `ui/dialog.js`).
 * @param {string} title @param {Node[]} kids @param {HTMLElement} [help]
 */
export function panelField(title, kids, help) {
  const wrap = document.createElement('div');
  wrap.className = 'panel-field';
  const heading = document.createElement('span');
  heading.className = 'panel-field-title';
  heading.textContent = title;
  if (help) heading.append(help);
  wrap.append(heading, ...kids);
  return wrap;
}

/**
 * A number box in inches that reports points, which is what a `Geometry` holds.
 * @param {string} label
 */
function inchBox(label) {
  const box = /** @type {HTMLInputElement} */ (document.createElement('input'));
  box.type = 'number';
  box.className = 'numeric-box';
  box.min = '1';
  box.max = '17';
  box.step = '0.1';
  box.setAttribute('aria-label', label);
  return {
    box,
    points: () => Math.round(Number(box.value) * 72 * 100) / 100,
    /** @param {number} points */
    set(points) { box.value = String(Math.round((points / 72) * 100) / 100); },
  };
}

/**
 * The card-size ladder, with a Custom row of two inch boxes under it.
 *
 * Shared by both panels rather than written twice: the export page offered the
 * presets and no way past them, so a reader who wanted 4x3in had to open the
 * studio for a number the quick page could perfectly well take.
 *
 * @param {Object} config
 * @param {Record<string, any>} config.geometry  `presets.geometry`
 * @param {import('../core/types.js').Geometry} config.value
 * @param {(patch:Partial<import('../core/types.js').SheetSpec>)=>void} config.onChange
 */
export function cardSizeControl({ geometry, value, onChange }) {
  let current = value;
  const width = inchBox(t('format.cardWidth'));
  const height = inchBox(t('format.cardHeight'));
  const custom = document.createElement('div');
  custom.className = 'numeric-custom';
  const unit = (/** @type {string} */ text) => {
    const span = document.createElement('span');
    span.className = 'numeric-unit';
    span.textContent = text;
    return span;
  };
  custom.append(width.box, unit('×'), height.box, unit(t('format.inches')));

  /** The card the reader chose: the folded panel, or the whole sheet (`foldSized`). */
  const panel = () => chosenCard(current);
  /** Which preset the panel corresponds to, if any. */
  const presetOf = () => Object.entries(geometry).find(
    ([, g]) => Math.abs(g.pageW - panel().pageW) < 0.01 && g.pageH === current.pageH,
  )?.[0] ?? '';

  // The boxes hold the panel's size; the fold is put back on whatever they say.
  const push = () => onChange({
    geometry: foldedGeometry({ ...panel(), pageW: width.points(), pageH: height.points() }, current.fold ?? 0),
  });
  width.box.addEventListener('change', push);
  height.box.addEventListener('change', push);

  const group = segmented({
    label: t('format.cardSize'),
    value: presetOf(),
    options: [
      ...cardOptions(geometry),
      { value: '', caption: t('format.custom'), title: t('format.cardCustom'), glyph: customGlyph() },
    ],
    // A different card is a different sheet, so a preset takes its margins, gap,
    // columns and natural face count wholesale rather than keeping values tuned for
    // the old shape. Custom keeps the size that is there and just opens the boxes.
    onChange: (id) => {
      custom.hidden = id !== '';
      // A preset is a panel; the fold in force is kept and multiplied out.
      if (id) onChange({ geometry: foldedGeometry({ ...geometry[id], foldSized: current.foldSized }, current.fold ?? 0) });
    },
  });

  // **A passport is one card that opens**, so it is one choice with two positions
  // under it rather than two cards in the ladder. Open is two covers side by side,
  // folded down the spine -- a bifold of the closed card, crease gutter and all -- so
  // that is what it sets.
  const passport = segmented({
    label: t('format.card.passport'),
    value: current.fold === 2 ? 2 : 0,
    options: /** @type {[number, string][]} */ ([[0, 'format.card.passportClosed'], [2, 'format.card.passportOpen']])
      .map(([n, key]) => ({ value: n, caption: t(key), title: t(key), glyph: foldGlyph(Math.max(1, n)) })),
    onChange: (n) => onChange({ geometry: foldedGeometry({ ...geometry.passport }, n) }),
  });
  const wrap = document.createElement('div');
  wrap.append(group.group, passport.group);
  const show = () => {
    custom.hidden = presetOf() !== '';
    passport.group.hidden = presetOf() !== 'passport';
    passport.select(current.fold === 2 ? 2 : 0);
    width.set(panel().pageW);
    height.set(current.pageH);
  };
  show();

  return {
    group: wrap,
    custom,
    /** @param {import('../core/types.js').Geometry} next */
    sync(next) {
      current = next;
      group.select(presetOf());
      show();
    },
  };
}

/**
 * The colours a reader can set. The five section roles first, because those are the
 * encoding; ink last, because it is the one that makes a sheet unreadable if it is
 * got wrong, and it should not be the first thing to hand.
 */
const COLOUR_KEYS = [
  { key: 'roles.comm', labelKey: 'colour.comm' },
  { key: 'roles.money', labelKey: 'colour.money' },
  { key: 'roles.move', labelKey: 'colour.move' },
  { key: 'roles.stay', labelKey: 'colour.stay' },
  { key: 'roles.alert', labelKey: 'colour.alert' },
  { key: 'ink', labelKey: 'colour.ink' },
];

/**
 * The palette ladder, with a Custom row of swatches under it.
 *
 * Colour is how a section is coded on the card, so it is the part of a theme worth
 * handing over -- and the only part that can change without re-measuring anything,
 * which is why `themeColors` rides beside `themeId` rather than replacing it. The
 * theme underneath still supplies every size, leading and rule.
 *
 * @param {Object} config
 * @param {Record<string, any>} config.themes  id -> theme
 * @param {string} config.themeId
 * @param {Record<string,string>|undefined} config.themeColors
 * @param {(patch:Partial<import('../core/types.js').SheetSpec>)=>void} config.onChange
 */
export function paletteControl({ themes, themeId, themeColors, onChange }) {
  let state = { themeId, themeColors };
  const roles = (/** @type {string} */ id) => Object.values(themes[id]?.colors?.roles ?? {});

  // **Each swatch says what it colours.** These were six bare squares in a row: the
  // name was in `title` and `aria-label`, so a screen reader and a slow hover got it
  // and nobody else did -- and the one thing a reader needs to know here is which of
  // the five section roles they are about to change. The caption is the same string
  // the ink-mode and theme glyphs are labelled from, so the vocabulary matches the
  // rest of the panel.
  const swatches = COLOUR_KEYS.map((entry) => {
    const input = /** @type {HTMLInputElement} */ (document.createElement('input'));
    input.type = 'color';
    input.className = 'swatch';
    input.addEventListener('input', () => onChange({
      themeColors: { ...currentColours(), [entry.key]: input.value },
    }));
    const label = document.createElement('label');
    label.className = 'swatch-labelled';
    const caption = document.createElement('span');
    caption.className = 'small muted';
    caption.textContent = t(entry.labelKey);
    label.append(input, caption);
    return { ...entry, input, label };
  });
  const custom = document.createElement('div');
  custom.className = 'swatches';
  custom.append(...swatches.map((s) => s.label));

  /** Every colour the reader could have changed, defaulted from the base theme. */
  const currentColours = () => {
    /** @type {Record<string,string>} */ const out = {};
    for (const { key, input } of swatches) out[key] = input.value;
    return out;
  };
  const paint = () => {
    const base = themes[state.themeId]?.colors ?? {};
    for (const { key, input } of swatches) {
      const fallback = key.startsWith('roles.') ? base.roles?.[key.slice(6)] : base[key];
      input.value = state.themeColors?.[key] ?? fallback ?? '#000000';
    }
  };

  const group = segmented({
    label: t('format.colours'),
    value: state.themeColors ? 'custom' : state.themeId,
    options: [
      ...Object.keys(themes).map((id) => ({
        value: id,
        caption: id === 'cvd-safe' ? t('format.theme.accessible')
          : id === 'dark' ? t('format.theme.dark')
            : id === 'parchment' ? t('format.theme.parchment') : t('format.theme.reference'),
        title: themes[id]?.name ?? id,
        glyph: paletteGlyph(roles(id)),
      })),
      { value: 'custom', caption: t('format.custom'), title: t('format.coloursCustom'), glyph: customGlyph() },
    ],
    onChange: (value) => {
      custom.hidden = value !== 'custom';
      // Starting from what is on screen means the first swatch a reader drags moves
      // one colour rather than resetting the other five.
      if (value === 'custom') onChange({ themeColors: currentColours() });
      else onChange({ themeId: value, themeColors: undefined });
    },
  });
  custom.hidden = !state.themeColors;
  paint();

  return {
    group: group.group,
    custom,
    /** Every colour in effect, keyed as the theme files key them. The furniture
     * band's swatches are drawn from this, so a recoloured palette shows up there. */
    hexes: () => currentColours(),
    /** The five section-role colours in effect, which is what the ink-mode glyph
     * draws with -- a custom palette has to show up there too. */
    colours: () => COLOUR_KEYS.filter((c) => c.key.startsWith('roles.'))
      .map((c) => state.themeColors?.[c.key] ?? roles(state.themeId)[0] ?? '#000000')
      .map((c, i) => (state.themeColors ? c : roles(state.themeId)[i] ?? c)),
    /** @param {{themeId:string, themeColors?:Record<string,string>}} next */
    sync(next) {
      state = { themeId: next.themeId, themeColors: next.themeColors };
      group.select(next.themeColors ? 'custom' : next.themeId);
      custom.hidden = !next.themeColors;
      paint();
      redrawGlyphs(group.group, [
        ...Object.keys(themes).map((id) => paletteGlyph(roles(id))),
        customGlyph(),
      ]);
    },
  };
}

/** Swap the icons in a glyph group in place, for the ones that depend on other
 * settings. @param {HTMLElement} group @param {SVGElement[]} glyphs */
export function redrawGlyphs(group, glyphs) {
  [...group.querySelectorAll('.segment')].forEach((button, i) => {
    const old = button.querySelector('svg');
    if (old && glyphs[i]) old.replaceWith(glyphs[i]);
  });
}


/**
 * Which phone, once "Phone screen" is chosen.
 *
 * A wallpaper is the one output whose *physical* size is known exactly, and the
 * whole reason the phone presets are in points is that a point on the sheet is then
 * a point on the glass -- so the per-script legibility floors mean what they say.
 * The shapes are not interchangeable: 16:9 and 20:9 differ by a quarter of the
 * screen's height, which is a whole section of the card. So the ratio is in the
 * label, because it is the fact that decides.
 *
 * **Which phones a shape covers is in the caption.** It used to be only in the
 * segment's `title`, which on a phone -- the one device this control is about -- is
 * nowhere at all, because there is no hover: a reader with a 16 Plus could not tell
 * from a caption reading "iPhone 15/16" that their phone was in it, and it is, being
 * the same shape with bigger glass. Naming every family in the caption is what
 * answers that. A `models` paragraph under the buttons was tried as well and
 * removed -- it said the same thing a second time at ten times the length -- so the
 * roll now serves only as the hover tooltip, where prose costs nothing.
 * @param {Object} config
 * @param {Record<string, any>} config.geometry
 * @param {import('../core/types.js').Geometry} config.value
 * @param {(patch: {geometry: import('../core/types.js').Geometry}) => void} config.onChange
 */
export function phoneControl({ geometry, value, onChange }) {
  const models = Object.entries(geometry).filter(([, g]) => g.phone);
  const idOf = (/** @type {import('../core/types.js').Geometry} */ at) => models.find(
    ([, g]) => g.pageW === at.pageW && g.pageH === at.pageH,
  )?.[0] ?? '';

  const group = segmented({
    label: t('format.phoneLong'),
    value: idOf(value),
    // The name is `family · family · size, ratio`: the families are what the reader
    // recognises and the ratio is what actually differs, and 2.17:1 against 2.22:1 is
    // not a difference the glyph can draw at 30px. Every family reaches the caption
    // -- the middle one used to be dropped on the floor.
    //
    // **The diagonal is dropped and the ratio kept.** "6.5in, 2.17:1" on the sub line
    // was two facts where the control only turns on one: the presets are grouped by
    // *shape*, and the inch figure is the diagonal each was sized from, which is an
    // engineering note rather than something to choose between. It stays in `note`,
    // which is where the sourcing record lives.
    options: models.map(([id, g]) => {
      const parts = g.name.split('·').map((/** @type {string} */ part) => part.trim());
      const tail = /:\d|column/.test(parts[parts.length - 1]) ? parts.pop() : '';
      // `6.5in, 2.17:1` -> `2.17:1`; `1 column` has no ratio and keeps its own words.
      const ratio = (tail.match(/[\d.]+:[\d.]+/) ?? [tail])[0];
      return {
        value: id,
        caption: parts.join(' · '),
        sub: ratio,
        title: `${g.name} — ${g.models}`,
        glyph: pageGlyph({ pageW: g.pageW, pageH: g.pageH, columns: g.columns }),
      };
    }),
    onChange: (id) => onChange({ geometry: { ...geometry[id] } }),
  });

  // No roll of covered models under the ladder. It was added because the models were
  // only in a `title`, unreachable on a touch device -- but the fix that actually
  // answers "is my 16 Plus in this?" is naming the families in the caption, which the
  // line above now does. A paragraph of prose under the buttons said it a second
  // time and at ten times the length.
  const wrap = document.createElement('div');
  wrap.append(group.group);

  return {
    group: wrap,
    /** @param {import('../core/types.js').Geometry} next */
    sync(next) {
      group.select(idOf(next));
    },
  };
}

/**
 * Three stacked entries whose divider is either in one place or in three, which
 * is the whole of what the setting does.
 * @param {boolean} even
 */
export function splitGlyph(even) {
  const box = 30;
  const svg = frame(box, box);
  // The dividers, at a fixed fraction or at three different ones.
  const at = even ? [0.5, 0.5, 0.5] : [0.38, 0.62, 0.47];
  at.forEach((frac, i) => {
    const y = 5 + i * 7;
    const x = 3 + (box - 6) * frac;
    // The target half, left-aligned; the gloss half, right-aligned. Same shape as
    // `itemGlyph` draws, at a size that reads at 30px.
    svg.append(svgEl('rect', { x: 3, y, width: (x - 3) * 0.72, height: 2, rx: 0.8, class: 'g-ink' }));
    svg.append(svgEl('rect', {
      x: box - 3 - (box - 3 - x) * 0.72, y, width: (box - 3 - x) * 0.72, height: 2, rx: 0.8, class: 'g-ink faint',
    }));
    svg.append(svgEl('line', {
      x1: x, y1: y - 1.5, x2: x, y2: y + 3.5, class: 'g-accent-line',
    }));
  });
  return svg;
}

/**
 * Three columns of rows on a page: ending level at the foot, or wherever their rows
 * run out.
 * @param {boolean} flush
 */
export function flushGlyph(flush) {
  const box = 30;
  const svg = frame(box, box);
  svg.append(svgEl('rect', { x: 2, y: 2, width: box - 4, height: box - 4, rx: 1.5, class: 'g-page' }));
  // Rows per column. Ragged, they keep their pitch and each column stops where its
  // rows run out; flush, the same rows are spaced to reach the foot.
  const counts = [6, 4, 5];
  counts.forEach((n, c) => {
    const x = 4.5 + c * 7.4;
    const pitch = flush ? (box - 11) / (n - 1) : 3.4;
    for (let r = 0; r < n; r += 1) {
      svg.append(svgEl('rect', { x, y: 5 + r * pitch, width: 6, height: 1.8, rx: 0.6, class: 'g-ink' }));
    }
  });
  // The foot of the face, which the flush columns meet.
  svg.append(svgEl('line', { x1: 4, y1: box - 4.2, x2: box - 4, y2: box - 4.2, class: 'g-accent-line' }));
  return svg;
}

/**
 * Re-set a glyph group's captions and tooltips, the same way `redrawGlyphs`
 * re-sets its drawings. Needed by any group whose labels name something the reader
 * chose, rather than naming a fixed setting -- the column list names the two
 * languages, so it changes whenever either of them does.
 * @param {HTMLElement} group
 * @param {{caption:string, title?:string}[]} labels
 */
export function relabelGlyphs(group, labels) {
  [...group.querySelectorAll('.segment')].forEach((button, i) => {
    const label = labels[i];
    if (!label) return;
    const caption = button.querySelector('.segment-caption');
    if (caption) setCaption(caption, label.caption);
    if (label.title) /** @type {HTMLElement} */ (button).title = label.title;
  });
}

/**
 * How much of a lock screen the operating system draws over, as fractions of the
 * screen's height kept clear at each end.
 *
 * **These numbers are observational, and deliberately coarse.** Neither iOS nor
 * Android publishes a safe area for wallpaper: there is no API, the layouts change
 * between releases, and Android's clock is *dynamic* -- large when there are no
 * notifications, shrinking to a corner when one arrives. Apple's own guidance to
 * wallpaper designers is the vaguest form of it, that detail in roughly the top
 * third is obscured. So the ladder is a starting point rather than a
 * specification, and the thing to trust is the band drawn on the canvas, which is
 * why it is drawn: a reader can hold the phone up against it. Custom takes exact
 * fractions for anyone who has measured their own screen.
 *
 * What the two systems *do* publish, and what these fractions are built out of.
 * iOS safe-area insets, portrait: 47pt at the top on the notch generations (iPhone
 * 12/13/14), 50pt on the mini, 59pt on the Dynamic Island ones (14 Pro onward), and
 * 34pt at the bottom for the home indicator on all of them; a lock-screen control
 * is at least a 44pt tap target (Apple's HIG minimum). Android, from AOSP:
 * `status_bar_height_portrait` 24dp and `navigation_bar_height` 48dp in
 * `core/res/res/values/dimens.xml`; `keyguard_clock_top_margin` 18dp and
 * `keyguard_status_view_bottom_margin` 20dp in `packages/SystemUI/res/values`; and
 * `keyguard_affordance_vertical_offset` 32dp -- the bottom shortcut icons -- in
 * `packages/SystemUI/res-keyguard/values`.
 *
 * What neither publishes is the one measurement that dominates the top band: how
 * tall the big clock itself is. Apple states no size for it, and AOSP's Material You
 * clock sizes its own text at runtime instead of from a dimen. So the top stays an
 * estimate built on sourced parts -- island or status bar, a date line, and a clock
 * of roughly 100-140pt -- which puts the foot of the band near 30% of a 852pt
 * iPhone, and near the same fraction of a 667pt SE, because the furniture is
 * anchored to the top and roughly fixed in size while the screen below it is
 * shorter. That is why one pair of fractions serves every preset: a per-model
 * table would be arithmetic on an estimate, which is false precision, and the
 * fractions are already ahead of the estimate's own error bars.
 *
 * Both ends, because both systems put controls at the bottom -- the flashlight and
 * camera on one, two shortcut buttons on the other -- and a phrase under those is
 * a phrase you cannot read.
 */
export const RESERVE_CHOICES = [
  { value: { top: 0, bottom: 0 }, captionKey: 'format.reserve.none' },
  { value: { top: 0.30, bottom: 0.12 }, captionKey: 'format.reserve.ios' },
  { value: { top: 0.26, bottom: 0.12 }, captionKey: 'format.reserve.android' },
  { value: { top: 0.42, bottom: 0.12 }, captionKey: 'format.reserve.widgets' },
];

/**
 * A phone with the reserved bands shaded and the rows that survive drawn between
 * them, so the choice is a picture of the screen rather than two percentages.
 * @param {{top:number, bottom:number}} reserve
 */
export function reserveGlyph(reserve) {
  const box = 30;
  const svg = frame(box, box);
  const w = 15;
  const x = (box - w) / 2;
  const y = 2;
  const h = box - 4;
  svg.append(svgEl('rect', { x, y, width: w, height: h, rx: 2, class: 'g-page' }));

  const top = h * reserve.top;
  const bottom = h * reserve.bottom;
  if (top > 0.5) {
    svg.append(svgEl('rect', { x: x + 1, y: y + 1, width: w - 2, height: top - 1, class: 'g-shade' }));
    // The clock, so the shaded band reads as "something is here" rather than as a
    // crop mark.
    svg.append(svgEl('rect', {
      x: x + 3, y: y + top / 2 - 1.4, width: w - 6, height: 2.8, rx: 0.6, class: 'g-ink faint',
    }));
  }
  if (bottom > 0.5) {
    svg.append(svgEl('rect', {
      x: x + 1, y: y + h - bottom, width: w - 2, height: bottom - 1, class: 'g-shade',
    }));
  }
  // The rows that are left, at the pitch the card actually sets them.
  for (let ry = y + top + 2; ry < y + h - bottom - 1.4; ry += 2.6) {
    svg.append(svgEl('rect', { x: x + 2.5, y: ry, width: w - 5, height: 1.2, rx: 0.4, class: 'g-ink' }));
  }
  return svg;
}

/**
 * A lock screen and a level meter on it: three rising bars, as many filled as the
 * level is high -- none for Off, whose screen is the reader's own card.
 * @param {number} bars  0 to 3
 */
export function lockGlyph(bars) {
  const box = 30;
  const svg = frame(box, box);
  const w = 15;
  const x = (box - w) / 2;
  svg.append(svgEl('rect', { x, y: 2, width: w, height: box - 4, rx: 2, class: 'g-page' }));
  // The clock, so the shape reads as a lock screen rather than as a page.
  svg.append(svgEl('rect', { x: x + 3, y: 5, width: w - 6, height: 2.8, rx: 0.6, class: 'g-ink faint' }));
  for (let i = 0; i < 3; i += 1) {
    const h = 4 + i * 3;
    svg.append(svgEl('rect', {
      x: x + 2.8 + i * 3.6, y: 24 - h, width: 2.4, height: h, rx: 0.5,
      class: i < bars ? 'g-accent' : 'g-ink faint',
    }));
  }
  return svg;
}

/**
 * The lock-screen reserve ladder, with a Custom row of two percent boxes.
 *
 * Shared by both panels, and shown only on a `screen` preset: reserving a third of
 * a 7x5in card for a clock that is not there would be nonsense, and offering the
 * control anyway is the kind of thing that teaches a reader to ignore a panel.
 *
 * @param {Object} config
 * @param {import('../core/types.js').Geometry} config.value
 * @param {(patch:Partial<import('../core/types.js').SheetSpec>)=>void} config.onChange
 */
export function reserveControl({ value, onChange }) {
  let current = value;
  const pct = (/** @type {string} */ label) => {
    const box = /** @type {HTMLInputElement} */ (document.createElement('input'));
    box.type = 'number';
    box.className = 'numeric-box';
    box.min = '0';
    box.max = '60';
    box.step = '1';
    box.setAttribute('aria-label', label);
    return box;
  };
  const top = pct(t('format.reserveTop'));
  const bottom = pct(t('format.reserveBottom'));
  // What the bands are *for*, in words. The field is titled "Keep clear for the
  // clock" and drawn as a phone with a clock in a shaded band, and that was still
  // not enough to say "lock screen" to a reader who went looking for the setting
  // and asked for it to be added.
  const hint = document.createElement('p');
  hint.className = 'small muted panel-note';
  hint.textContent = t('format.reserveHint');
  const custom = document.createElement('div');
  custom.className = 'numeric-custom';
  const unit = () => {
    const span = document.createElement('span');
    span.className = 'numeric-unit';
    span.textContent = t('format.percent');
    return span;
  };
  // Turkish writes `%50`, not `50 %`.
  custom.append(...(PERCENT_FIRST.has(uiLanguage())
    ? [unit(), top, unit(), bottom]
    : [top, unit(), bottom, unit()]));

  const reserveOf = () => current.reserve ?? { top: 0, bottom: 0 };
  const asKey = (/** @type {{top:number, bottom:number}} */ r) => `${r.top.toFixed(3)}|${r.bottom.toFixed(3)}`;
  const presetOf = () => (RESERVE_CHOICES.find((c) => asKey(c.value) === asKey(reserveOf()))
    ? asKey(reserveOf()) : '');

  const push = () => onChange({
    geometry: {
      ...current,
      reserve: { top: Number(top.value) / 100, bottom: Number(bottom.value) / 100 },
    },
  });
  top.addEventListener('change', push);
  bottom.addEventListener('change', push);

  const paint = () => {
    const r = reserveOf();
    top.value = String(Math.round(r.top * 100));
    bottom.value = String(Math.round(r.bottom * 100));
    custom.hidden = presetOf() !== '';
  };

  const group = segmented({
    label: t('format.reserve'),
    value: presetOf(),
    options: [
      ...RESERVE_CHOICES.map((choice) => ({
        value: asKey(choice.value),
        caption: t(choice.captionKey),
        title: t('format.reserveTitle', {
          top: Math.round(choice.value.top * 100),
          bottom: Math.round(choice.value.bottom * 100),
        }),
        glyph: reserveGlyph(choice.value),
      })),
      {
        value: '',
        caption: t('format.custom'),
        title: t('format.reserve'),
        glyph: reserveGlyph({ top: 0.18, bottom: 0.3 }),
      },
    ],
    onChange: (key) => {
      const choice = RESERVE_CHOICES.find((c) => asKey(c.value) === key);
      if (choice) onChange({ geometry: { ...current, reserve: { ...choice.value } } });
      else custom.hidden = false;
    },
  });
  paint();

  const wrap = document.createElement('div');
  wrap.append(group.group, hint);

  return {
    group: wrap,
    custom,
    /** @param {import('../core/types.js').Geometry} next */
    sync(next) {
      current = next;
      group.select(presetOf());
      paint();
    },
  };
}

/** Gradient ids have to be document-unique, and reproducible: the same input drawing
 * the same output is the property the whole pipeline rests on, so a counter rather
 * than a random suffix. */
let gradientSeq = 0;

/**
 * The four backgrounds, each drawn as the wash it produces.
 *
 * A real gradient here, where the sheet itself uses a grid of flat cells: this is one
 * 30px icon the browser draws, not something three renderers have to agree on, so
 * approximating it would buy nothing.
 * @param {'none'|'tint'|'flag'|'sections'} mode
 * @param {string[]} colours  the section-role colours, for `sections`
 * @param {string[]} flag     the target language's flag colours, for `flag`
 * @param {string} tint
 */
export function backgroundGlyph(mode, colours, flag, tint) {
  const box = 30;
  const svg = frame(box, box);
  const page = { x: 4, y: 3, width: 22, height: 24 };
  svg.append(svgEl('rect', { ...page, class: 'g-page' }));
  if (mode !== 'none') {
    gradientSeq += 1;
    const id = `bg-${mode}-${gradientSeq}`;
    const stops = (mode === 'tint' ? [tint, tint]
      : (mode === 'flag' ? flag : colours)).filter(Boolean);
    const list = stops.length ? stops : ['#FFFFFF'];
    const grad = svgEl('linearGradient', { id, x1: '0', y1: '0', x2: '0.6', y2: '1' });
    list.forEach((c, i) => grad.append(svgEl('stop', {
      offset: String(list.length === 1 ? i : i / (list.length - 1)),
      'stop-color': c,
      // `tint` is taken literally on the sheet, so it is opaque here; the two
      // gradients are pulled most of the way to white, so they are faint.
      'stop-opacity': mode === 'tint' ? '1' : '0.34',
    })));
    const defs = svgEl('defs');
    defs.append(grad);
    svg.append(defs, svgEl('rect', { ...page, fill: `url(#${id})` }));
  }
  // Two lines of type, so the wash reads as being *behind* something.
  for (const y of [11, 19]) {
    svg.append(svgEl('rect', { x: 8, y, width: 14, height: 1.6, class: 'g-rule' }));
  }
  return svg;
}

/**
 * The paper's own colour: four modes, plus one sub-control that depends on which.
 *
 * White is the default and stays it. A wash costs ink on a sheet someone prints at
 * home, the reference card is white, and `low-ink` and `mono` drop it entirely --
 * `core/solve/background.js` is where that happens.
 *
 * **The swatch belongs to `tint` and the slider to the two gradients, never both.**
 * `tint` *is* the swatch: the reader names the paper colour outright, and there is
 * nothing left for a strength to mean. A flag's red and a section's blue are the
 * opposite case -- saturated, and useless as a background until they are pulled
 * almost to white, which is what there is to tune.
 * @param {Object} config
 * @param {import('../core/types.js').SheetSpec['background']} config.value
 * @param {() => string[]} config.roleColours
 * @param {string[]} config.flagColours
 * @param {string[]} [config.regions]  every country the target language serves
 * @param {(code:string) => string[]} [config.regionColours]  one country's flag colours
 * @param {(patch:{background:import('../core/types.js').BackgroundSpec})=>void} config.onChange
 */
export function backgroundControl({
  value, roleColours, flagColours, regions = [], regionColours = () => [], onChange,
}) {
  let state = {
    mode: value?.mode ?? 'none',
    color: value?.color ?? '#F6F2EA',
    strength: value?.strength ?? 0.06,
    rowShading: value?.rowShading ?? 1,
    flagRegions: value?.flagRegions ?? regions.slice(0, 2),
  };

  const swatch = /** @type {HTMLInputElement} */ (document.createElement('input'));
  swatch.type = 'color';
  swatch.className = 'swatch';
  swatch.setAttribute('aria-label', t('format.backgroundColour'));
  swatch.title = t('format.backgroundColour');

  const strength = /** @type {HTMLInputElement} */ (document.createElement('input'));
  strength.type = 'range';
  strength.min = '0.01';
  strength.max = '0.16';
  strength.step = '0.01';
  strength.setAttribute('aria-label', t('format.backgroundStrength'));

  /**
   * Which of the target language's countries the flag wash reads.
   *
   * It read the registry's first two unconditionally, so a Spanish card was Spain and
   * Mexico and an Arabic one Saudi Arabia and Egypt however far from either you were
   * standing — and for the eight-country languages that is a decision the reader is
   * the only one able to make. Toggles rather than a `<select>`, because more than one
   * is the interesting case and the wash blends them.
   *
   * The swatch is the flag's own colours rather than its emoji: regional-indicator
   * pairs do not render as flags on Windows, which `ui/flags.js` documents at length —
   * and here the colours *are* the setting, so showing them is more honest than
   * showing a picture of them.
   */
  const flagPicker = document.createElement('div');
  flagPicker.className = 'flag-picker';
  const flagBoxes = regions.map((/** @type {string} */ code) => {
    const box = /** @type {HTMLInputElement} */ (document.createElement('input'));
    box.type = 'checkbox';
    box.addEventListener('change', () => push({
      flagRegions: flagBoxes
        .filter((/** @type {{box:HTMLInputElement}} */ f) => f.box.checked)
        .map((/** @type {{code:string}} */ f) => f.code),
    }));
    const strip = document.createElement('span');
    strip.className = 'flag-strip';
    for (const colour of regionColours(code)) {
      const band = document.createElement('span');
      band.style.background = colour;
      strip.append(band);
    }
    const label = document.createElement('label');
    label.className = 'flag-choice';
    label.title = regionName(code);
    const name = document.createElement('span');
    name.className = 'small muted';
    name.textContent = regionName(code);
    label.append(box, strip, name);
    flagPicker.append(label);
    return { code, box };
  });

  // How much of the alternating item shading there is -- the other half of a page
  // background, since an unshaded row used to paint paper straight over the wash and
  // a shaded one still covers it. A slider rather than three named modes, because the
  // useful settings are the ones in between and naming three was picking which.
  const shading = /** @type {HTMLInputElement} */ (document.createElement('input'));
  shading.type = 'range';
  shading.min = '0';
  shading.max = '1';
  shading.step = '0.05';
  shading.setAttribute('aria-label', t('format.backgroundRows'));
  shading.title = t('format.backgroundRows');
  shading.addEventListener('input', () => push({ rowShading: Number(shading.value) }));

  // Both sliders carry a visible caption. The strength one had its name in
  // `aria-label` only, so on screen it was an unlabelled slider next to an unlabelled
  // swatch and the reader had to drag it to find out what it did.
  const strengthField = document.createElement('div');
  strengthField.className = 'numeric-custom';
  strengthField.append(
    Object.assign(document.createElement('span'), {
      className: 'small muted', textContent: t('format.backgroundStrength'),
    }),
    strength,
  );

  const custom = document.createElement('div');
  custom.className = 'background-custom';
  custom.append(swatch, strengthField, flagPicker);
  // Under the background's own slider, and always offered: the item shading is worth
  // turning down on white paper too, where it is simply a cleaner card.
  const rowsField = document.createElement('div');
  rowsField.className = 'numeric-custom rows-shading';
  rowsField.append(
    Object.assign(document.createElement('span'), {
      className: 'small muted', textContent: t('format.backgroundRows'),
    }),
    shading,
  );

  const paint = () => {
    swatch.value = state.color;
    strength.value = String(state.strength);
    swatch.hidden = state.mode !== 'tint';
    strengthField.hidden = state.mode === 'tint' || state.mode === 'none';
    flagPicker.hidden = state.mode !== 'flag' || !regions.length;
    custom.hidden = state.mode === 'none';
    shading.value = String(state.rowShading);
    for (const { code, box } of flagBoxes) box.checked = state.flagRegions.includes(code);
  };

  /** @param {Partial<typeof state>} patch */
  const push = (patch) => {
    state = { ...state, ...patch };
    paint();
    onChange({ background: { ...state } });
  };
  swatch.addEventListener('input', () => push({ color: swatch.value }));
  strength.addEventListener('input', () => push({ strength: Number(strength.value) }));

  /** @type {('none'|'tint'|'flag'|'sections')[]} */
  const MODES = ['none', 'tint', 'flag', 'sections'];
  const options = () => MODES.map((mode) => ({
    value: mode,
    caption: t(`format.background.${mode}`),
    title: t(`format.backgroundTitle.${mode}`),
    glyph: backgroundGlyph(mode, roleColours(), flagColours, state.color),
  }));

  const group = segmented({
    label: t('format.backgroundLong'),
    value: state.mode,
    options: options(),
    onChange: (mode) => push({ mode }),
  });
  paint();

  return {
    group: group.group,
    custom,
    rowsField,
    /** @param {import('../core/types.js').SheetSpec['background']} next */
    sync(next) {
      state = {
        mode: next?.mode ?? 'none',
        color: next?.color ?? state.color,
        strength: next?.strength ?? state.strength,
        rowShading: next?.rowShading ?? state.rowShading,
        flagRegions: next?.flagRegions ?? state.flagRegions,
      };
      paint();
      group.select(state.mode);
      redrawGlyphs(group.group, options().map((o) => o.glyph));
    },
  };
}

/**
 * The running head: where the band goes, and what each of its three positions holds.
 *
 * Extracted so the quick page and the studio share one implementation rather than
 * two — the band is a *printing* choice as much as a layout one, and the quick page
 * had no way to reach it at all.
 *
 * Three positions, each taking any number of slots joined with a bullet by the
 * solver. It was two positions of one slot each, chosen from a `<select>`, so a folio
 * and the pair could not both print, the middle of the band was unreachable, and
 * nothing said the two sides were independent. Checkboxes because the question is
 * "which of these five" and not "one of these five".
 * @param {Object} config
 * @param {import('../core/types.js').SheetSpec} config.spec
 * @param {(patch:Partial<import('../core/types.js').SheetSpec>)=>void} config.onChange
 * @param {() => {key:string, hex:string, label:string}[]} [config.colours]  the
 *   theme colours a band may be set in, read live so recolouring the palette
 *   recolours the swatches
 */
export function headControl({ spec, onChange, colours = () => [] }) {
  /** @type {import('../core/types.js').HeadSlot[]} */
  // `theme` last before `custom`: it is the newest and the only one that names a
  // group of sections rather than a fact about the sheet.
  const SLOTS = ['page', 'pair', 'region', 'legend', 'theme', 'logo', 'custom'];
  const SIDES = /** @type {const} */ (['left', 'center', 'right']);
  const SPANS = /** @type {const} */ (['full', 'left', 'center', 'right']);
  const REACHES = /** @type {const} */ (['band', 'corner', 'edge']);
  /** A position may hold a bare slot in a spec saved before it became a list. */
  const listOf = (/** @type {any} */ held) => new Set(
    (Array.isArray(held) ? held : [held]).filter(Boolean));

  let held = spec;
  /**
   * The editor's own bands, authoritative between solves.
   *
   * **Two changes inside one debounce window used to lose the first.** `push` read
   * the bands back out of `held`, and `held` only caught up when the app called
   * `paint` after a solve -- which is debounced. So ticking the pair and then
   * immediately choosing a left tab sent the second patch built on the spec as it
   * was *before* the pair, and the pair came back unticked. The panel gained two
   * more ladders recently, which made a gesture pair like that much easier to hit.
   *
   * So the editor keeps its own copy, updates it on every push, and adopts the app's
   * version whenever `paint` runs -- the app stays authoritative across a solve, and
   * the editor is authoritative within one.
   */
  let bands = /** @type {{head:import('../core/types.js').HeadBand|null,
   *                      foot:import('../core/types.js').HeadBand|null}} */ ({
    head: null, foot: null,
  });

  /**
   * The old shape, read once so the control opens on whatever was saved.
   *
   * `at` is the discriminator, exactly as in `headBands`: the new shape has no such
   * field. Written back in the new shape, so opening the panel migrates the spec.
   * @param {import('../core/types.js').SheetSpec} from
   */
  const bandsOf = (from) => {
    const legacy = /** @type {any} */ (from.head);
    if (legacy && typeof legacy.at === 'string') {
      /** @type {import('../core/types.js').HeadBand|null} */
      const band = legacy.at === 'none' ? null : {
        span: 'full', left: legacy.left, center: legacy.center, right: legacy.right,
        text: legacy.text,
      };
      return legacy.at === 'bottom' ? { head: null, foot: band } : { head: band, foot: null };
    }
    return {
      head: /** @type {import('../core/types.js').HeadBand|null} */ (from.head ?? null),
      foot: from.foot ?? null,
    };
  };

  /**
   * One band's editor: whether it is on, where its content sits, what it holds, and
   * what colour it is.
   *
   * Built twice rather than once with a position argument, because a header and a
   * footer are now independent — that was the point of the change. `which` is the
   * spec field, which is also the position: `head` is the top band and `foot` the
   * bottom one.
   * @param {'head'|'foot'} which
   */
  const bandEditor = (which) => {
    const text = /** @type {HTMLInputElement} */ (document.createElement('input'));
    text.type = 'text';
    text.id = `${which}-text`;
    text.className = 'text-box';
    text.placeholder = t('format.headTextPlaceholder');
    text.value = bandsOf(spec)[which]?.text ?? '';

    /** @param {Partial<import('../core/types.js').HeadBand>|null} patch */
    const push = (patch) => {
      const next = patch === null ? null : {
        span: 'full', left: [], center: [], right: [],
        .../** @type {any} */ (bands[which]), ...patch, text: text.value,
      };
      // Recorded before it is sent, so a second gesture in the same debounce window
      // builds on this one rather than on the spec as it was two changes ago.
      bands = { ...bands, [which]: next };
      // Both fields every time, so a legacy `head.at` is written out of the spec on
      // the first touch rather than lingering beside the new shape.
      onChange(/** @type {Partial<import('../core/types.js').SheetSpec>} */ ({
        head: bands.head ?? undefined,
        foot: bands.foot ?? undefined,
      }));
    };
    text.addEventListener('change', () => push({}));

    /**
     * What a band comes back as when it is switched on.
     *
     * The folio arrives already ticked, so turning a band on prints a page number
     * rather than an empty line the reader has to go and fill. That used to be
     * carried by the odd idiom of an `at: 'none'` band that still held slots -- off,
     * but remembering what it would say. With two independent bands the off state is
     * simply absence, so the memory moves here: a spec saved in the old shape hands
     * back whatever it was configured with, and anything else gets the folio.
     * @param {import('../core/types.js').SheetSpec} from
     */
    const seed = (from) => {
      const legacy = /** @type {any} */ (from.head);
      if (legacy && typeof legacy.at === 'string' && legacy.at === 'none'
        && SIDES.some((side) => listOf(legacy[side]).size)) {
        return {
          span: 'full', left: legacy.left, center: legacy.center, right: legacy.right,
          text: legacy.text,
        };
      }
      return { span: 'full', left: [], center: [], right: ['page'], text: '' };
    };

    const on = /** @type {HTMLInputElement} */ (document.createElement('input'));
    on.type = 'checkbox';
    on.id = `${which}-on`;
    on.addEventListener('change', () => push(on.checked
      ? /** @type {any} */ (seed(held))
      : null));
    const onLabel = document.createElement('label');
    onLabel.className = 'head-on';
    onLabel.append(on, Object.assign(document.createElement('span'), {
      textContent: t(`format.band.${which}`),
    }));

    const span = segmented({
      label: t('format.headSpan'),
      value: 'full',
      options: SPANS.map((id) => ({
        value: id,
        caption: t(`format.headSpan.${id}`),
        title: t(`format.headSpanTitle.${id}`),
        glyph: headSpanGlyph(id),
      })),
      onChange: (value) => push({
        span: /** @type {'full'|'left'|'center'|'right'} */ (value),
      }),
    });

    const sides = SIDES.map((side) => {
      /** @type {{id:import('../core/types.js').HeadSlot, box:HTMLInputElement}[]} */
      const boxes = SLOTS.map((id) => {
        const box = /** @type {HTMLInputElement} */ (document.createElement('input'));
        box.type = 'checkbox';
        box.id = `${which}-${side}-${id}`;
        box.addEventListener('change', () => {
          push({ [side]: boxes.filter((b) => b.box.checked).map((b) => b.id) });
        });
        return { id, box };
      });
      const wrap = document.createElement('fieldset');
      wrap.className = 'head-side';
      wrap.append(
        Object.assign(document.createElement('legend'), { textContent: t(`format.head.${side}`) }),
        ...boxes.map(({ id, box }) => {
          const label = document.createElement('label');
          label.title = t(`format.headSlot.${id}`);
          label.append(box, Object.assign(document.createElement('span'), {
            textContent: t(`format.headSlot.${id}`),
          }));
          return label;
        }),
      );
      return { side, boxes, wrap };
    });

    // The colours on offer, which are the theme's own: a band can only ever be a
    // colour already on the card. Keys are fixed; the hexes move when the reader
    // recolours the palette, so `paint` reads them again.
    const palette = colours();

    // Colour, which is a separate question from emphasis: "make the emergency number
    // red" is not "make it bold".
    //
    // Swatches rather than a dropdown of six colour names -- this and the tab colour
    // below were the last two controls in the panel that named a thing instead of
    // showing it. A colour is the one setting the panel's line-drawing glyphs cannot
    // express, because the option *is* its appearance, so it gets the swatch row from
    // `chips.js` that the card's own row popup uses.
    const colour = swatchRow({
      colours: palette,
      label: t('format.headColour'),
      id: `${which}-colour`,
      none: { key: '', label: t('format.headColour.default') },
      onPick: (key) => push({ colour: key || undefined }),
    });
    const colourField = document.createElement('div');
    colourField.className = 'numeric-custom';
    colourField.append(Object.assign(document.createElement('span'), {
      className: 'small muted', textContent: t('format.headColour'),
    }), colour.row);
    // Nothing to choose between where the caller offers no colours -- the export
    // page's own copy of this control -- and a lone opt-out swatch with nothing to
    // opt out of is worse than no row. The band still takes the theme's default.
    colourField.hidden = !palette.length;

    // **The tab**: the same band, on a solid rectangle flush with the corner, in
    // white. A stack of printed cards is hard to tell apart face-on, and this is the
    // one thing on a sheet that is visible from its edge.
    //
    // Three glyph segments rather than a dropdown of eight colour names, which is
    // what this was: a row of eight chips would have been no better, because the real
    // choice underneath the colour list is whether each face takes its *own* section's
    // colour -- so a cut stack is five colours and the colour means something -- or
    // whether the whole set shares one. Which colour is the tail of the second answer,
    // and it appears as a swatch row once that answer has been given.

    // Which colour, once the reader has said they all share one. Held here as well
    // as in the spec, because the `one` segment has to send *some* key the moment it
    // is chosen and the band may never have carried one.
    let fixedKey = palette[0]?.key ?? 'ink';
    const fixed = swatchRow({
      colours: palette,
      label: t('format.headFillOne'),
      id: `${which}-fill-colour`,
      onPick: (key) => { fixedKey = key; push({ fill: key }); },
    });
    const fixedField = document.createElement('div');
    fixedField.className = 'numeric-custom';
    fixedField.append(Object.assign(document.createElement('span'), {
      className: 'small muted', textContent: t('format.headFillOne'),
    }), fixed.row);

    const fill = segmented({
      label: t('format.headFill'),
      value: 'none',
      options: [
        {
          value: 'none',
          caption: t('format.headFill.none'),
          title: t('format.headFillTitle.none'),
          glyph: headFillGlyph('none'),
        },
        {
          value: 'section',
          caption: t('format.headFill.perFace'),
          title: t('format.headFill.section'),
          glyph: headFillGlyph('section'),
        },
        // Dropped where the caller offers no keys -- the export page's own copy of
        // this control passes none -- because a segment that opens an empty list is
        // worse than one segment fewer.
        ...(palette.length ? [{
          value: 'one',
          caption: t('format.headFill.oneColour'),
          title: t('format.headFillTitle.one'),
          glyph: headFillGlyph('one'),
        }] : []),
      ],
      onChange: (value) => push({
        fill: value === 'none' ? undefined : value === 'section' ? 'section' : fixedKey,
      }),
    });

    // How far that rectangle reaches: the band's own strip, the corner, or the whole
    // outer edge of the face. A different question from `span`, which places the
    // band's *content* along the width -- this is the other axis, and it decides
    // whether a stack is read offset up the page or fanned sideways. It costs the
    // columns nothing either way, so it sits beside the tab rather than beside the
    // geometry. Hidden until there is a tab for it to shape.
    const reach = segmented({
      label: t('format.headReach'),
      value: 'band',
      options: REACHES.map((id) => ({
        value: id,
        caption: t(`format.headReach.${id}`),
        title: t(`format.headReachTitle.${id}`),
        glyph: headReachGlyph(id),
      })),
      onChange: (value) => push({
        fillReach: /** @type {'band'|'corner'|'edge'} */ (value),
      }),
    });
    const reachField = document.createElement('div');
    reachField.className = 'numeric-custom';
    reachField.append(reach.group);

    const slots = document.createElement('div');
    slots.className = 'head-slots';
    slots.append(
      span.group, ...sides.map((sd) => sd.wrap), text,
      fill.group, fixedField, reachField, colourField,
    );

    /** @param {import('../core/types.js').SheetSpec} from */
    const paint = (from) => {
      const band = /** @type {any} */ (bandsOf(from)[which]);
      on.checked = Boolean(band);
      slots.hidden = !band;
      span.select(band?.span ?? 'full');
      // Any fill that is not `section` is a theme key, which is the `one` segment
      // with that key chosen underneath it.
      const tab = !band?.fill ? 'none' : band.fill === 'section' ? 'section' : 'one';
      fill.select(tab);
      if (tab === 'one') fixedKey = band.fill;
      // Hexes as well as the mark, because the palette above this control can have
      // moved since the row was built.
      const now = colours();
      colour.paint(band?.colour ?? '', now);
      fixed.paint(fixedKey, now);
      // `!palette.length` as well as the segment, because the export page's copy of
      // this control offers no colours and a spec made in the studio can still arrive
      // here with a fill: an empty row is worse than no row.
      fixedField.hidden = tab !== 'one' || !palette.length;
      reach.select(band?.fillReach ?? 'band');
      reachField.hidden = tab === 'none';
      // The free-text box is only useful where a position asks for the reader's text.
      text.hidden = !SIDES.some((side) => listOf(/** @type {any} */ (band)?.[side]).has('custom'));
      for (const { side, boxes } of sides) {
        const set = listOf(/** @type {any} */ (band)?.[side]);
        for (const { id, box } of boxes) box.checked = set.has(id);
      }
    };

    const wrap = document.createElement('div');
    wrap.className = 'head-band';
    wrap.append(onLabel, slots);
    return { wrap, paint };
  };

  const head = bandEditor('head');
  const foot = bandEditor('foot');
  /** @param {import('../core/types.js').SheetSpec} from */
  const paint = (from) => {
    held = from;
    // The app's spec wins across a solve: it has been through `headBands`, so it
    // carries any migration of the legacy `at` shape and anything another control
    // changed.
    bands = bandsOf(from);
    head.paint(from);
    foot.paint(from);
  };
  paint(spec);

  return {
    field: panelField(t('format.head'), [head.wrap, foot.wrap]),
    /** @param {import('../core/types.js').SheetSpec} next */
    sync(next) {
      paint(next);
    },
  };
}

/**
 * How far a tab's colour reaches, drawn as the colour itself on a face.
 *
 * The one thing a reader is choosing here is *where the ink lands*, so the glyph is
 * the ink: an accent block on a page with its columns in, and the three options
 * differ only in how much of the page's own edge that block takes. Drawn as a left
 * tab in all three, because the side is the neighbouring control's question and
 * varying it here would make two controls look like one.
 *
 * The first column starts lower than the other two in all three, which is true and is
 * the point: a tab is charged to the column it sits over, and no reach charges
 * anything on top of that. The rail takes a lane of its own and the columns move in
 * beside it rather than lying under it -- also true, and the reason `edge` is
 * printable at all.
 * @param {'band'|'corner'|'edge'} reach
 */
export function headReachGlyph(reach) {
  const box = 30;
  const svg = frame(box, box);
  svg.append(svgEl('rect', { x: 3, y: 5, width: 24, height: 18, rx: 1.5, class: 'g-page' }));
  // The columns stop short of the page on all four sides, because the margin is
  // where the whole difference between these three options lives: without that
  // clearance the rail would read as a fourth column rather than as the edge.
  const lane = reach === 'edge';
  for (let c = 0; c < 3; c += 1) {
    const top = c === 0 ? 11.8 : 7.5;
    svg.append(svgEl('rect', {
      x: (lane ? 8.2 : 7) + c * (lane ? 6 : 6.4), y: top, width: lane ? 4.8 : 5.2,
      height: 21.5 - top, class: 'g-col',
    }));
  }
  // Down to 11 in all three: the tab's inner edge is the boundary with the columns,
  // and it is the one edge of it that does not move.
  const top = reach === 'band' ? 8 : 5;
  svg.append(svgEl('rect', { x: 3, y: top, width: 9.5, height: 11 - top, class: 'g-accent' }));
  if (reach === 'edge') {
    svg.append(svgEl('rect', { x: 3, y: 5, width: 3.8, height: 18, class: 'g-accent' }));
  }
  return svg;
}

/**
 * What a tab is for, drawn as the thing it is for: two cards of the same set.
 *
 * This replaced a dropdown of eight colour names, and a row of eight swatches would
 * have been no better on its own -- the question underneath the colour list is not
 * "which blue" but "does each card get its own colour or do they all share one". So
 * the glyphs show two cards and differ in whether their tabs match, and the swatch
 * row for picking the shared one appears beneath, where it is an answer to something.
 * @param {'none'|'section'|'one'} kind
 */
export function headFillGlyph(kind) {
  const box = 30;
  const svg = frame(box, box);
  // Two cards side by side rather than a fanned stack of three, which is what this
  // drew first. The stack was the truer picture and it did not survive 30px: at the
  // offset that fits, the cards behind showed as hairlines and all three glyphs read
  // as one smudge. Two whole cards answer the actual question -- do their tabs match?
  // -- at a size where the answer is legible.
  const marks = kind === 'section' ? ['g-accent', 'g-ink'] : ['g-accent', 'g-accent'];
  for (let i = 0; i < 2; i += 1) {
    const x = 1 + i * 15.5;
    svg.append(svgEl('rect', { x, y: 5, width: 12.5, height: 20, rx: 1.2, class: 'g-page' }));
    for (let c = 0; c < 2; c += 1) {
      svg.append(svgEl('rect', {
        x: x + 2 + c * 4.8, y: 12, width: 4, height: 11, class: 'g-col',
      }));
    }
    // No tab is not no band: the words are still there, in the ink, on paper.
    svg.append(kind === 'none'
      ? svgEl('rect', { x: x + 2, y: 8, width: 5, height: 1.6, rx: 0.7, class: 'g-ink faint' })
      : svgEl('rect', { x, y: 5, width: 6, height: 5, class: marks[i] }));
  }
  return svg;
}

/**
 * Where a band's content sits: across the whole width, or gathered into one edge.
 * @param {'full'|'left'|'center'|'right'} span
 */
export function headSpanGlyph(span) {
  const box = 30;
  const svg = frame(box, box);
  svg.append(svgEl('rect', { x: 3, y: 7, width: 24, height: 16, rx: 1.5, class: 'g-page' }));
  const marks = span === 'full'
    ? [[5, 4], [13.5, 3], [22, 4]]
    : span === 'left' ? [[5, 8]] : span === 'right' ? [[19, 8]] : [[12, 6]];
  for (const [x, w] of marks) {
    svg.append(svgEl('rect', { x, y: 9, width: w, height: 1.6, class: 'g-ink' }));
  }
  return svg;
}

/** A page with its fold lines, for the fold control. @param {number} panels */
export function foldGlyph(panels) {
  const svg = frame(30, 30);
  svg.append(svgEl('rect', { x: 3, y: 7, width: 24, height: 16, rx: 1.5, class: 'g-page' }));
  for (let i = 1; i < panels; i += 1) {
    const x = 3 + (24 * i) / panels;
    svg.append(svgEl('line', { x1: x, y1: 7, x2: x, y2: 23, class: 'g-line', 'stroke-dasharray': '1.5 1.5' }));
  }
  return svg;
}

/**
 * The card the reader chose, as a flat sheet: the folded card by default, or the
 * whole unfolded sheet when `foldSized` says the size is the sheet's.
 * @param {import('../core/types.js').Geometry} g
 * @returns {import('../core/types.js').Geometry}
 */
export function chosenCard(g) {
  const n = g.fold ?? 1;
  const sheet = g.foldSized === 'sheet';
  const { fold, ...flat } = g;
  return { ...flat, pageW: sheet ? g.pageW : g.pageW / n, columns: sheet ? g.columns : Math.max(1, Math.round(g.columns / n)) };
}

/**
 * A geometry refolded into `n` panels, keeping the card the reader chose.
 *
 * **By default the size they chose is the folded size.** A passport-cover card that
 * folds in two is two passport covers of paper, not one cut in half: the panel keeps
 * the width and the columns the reader picked, and the sheet is `n` of them side by
 * side, with the solver widening the gutters at the creases. With `foldSized: 'sheet'`
 * the chosen size is the unfolded sheet instead, and each panel takes a share of its
 * width and of its columns. `n` of 0 is flat.
 * @param {import('../core/types.js').Geometry} g @param {number} n
 * @returns {import('../core/types.js').Geometry}
 */
export function foldedGeometry(g, n) {
  const card = chosenCard(g);
  const to = n || 1;
  const sheet = g.foldSized === 'sheet';
  /** @type {import('../core/types.js').Geometry} */
  const next = {
    ...card,
    pageW: sheet ? card.pageW : card.pageW * to,
    columns: (sheet ? Math.max(1, Math.round(card.columns / to)) : card.columns) * to,
  };
  if (n) next.fold = n;
  return next;
}

/**
 * Flat, bifold or trifold, offered whatever the column count: choosing a fold
 * multiplies the panel out into the sheet, so the columns are always in threes when
 * there are three panels. It folds the card as it is *now* -- `sync` keeps it told --
 * not the card the panel was built with.
 * @param {{geometry: import('../core/types.js').Geometry, onChange:(patch:{geometry:import('../core/types.js').Geometry})=>void}} config
 */
export function foldControl({ geometry, onChange }) {
  let current = geometry;
  const options = [0, 2, 3].map((n) => ({
    value: n,
    caption: t(n === 0 ? 'format.fold.none' : n === 2 ? 'format.fold.bifold' : 'format.fold.trifold'),
    title: t(n === 0 ? 'format.fold.none' : n === 2 ? 'format.fold.bifold' : 'format.fold.trifold'),
    glyph: foldGlyph(Math.max(1, n)),
  }));
  const control = segmented({
    label: t('format.fold'),
    value: geometry.fold ?? 0,
    options,
    onChange: (n) => onChange({ geometry: foldedGeometry(current, n) }),
  });
  // **Which card the size is.** The folded card, with the sheet that many times wider,
  // or the unfolded sheet, with each panel a share of it. Switching keeps the size the
  // reader chose and refolds on the other reading of it.
  const basis = segmented({
    label: t('format.foldSize'),
    value: geometry.foldSized ?? 'panel',
    options: /** @type {['panel'|'sheet', string, number][]} */ ([
      ['panel', 'format.foldSize.folded', 1], ['sheet', 'format.foldSize.unfolded', 2],
    ]).map(([value, key, panels]) => ({ value, caption: t(key), title: t(key), glyph: foldGlyph(panels) })),
    onChange: (value) => onChange({
      geometry: foldedGeometry({ ...chosenCard(current), foldSized: value }, current.fold ?? 0),
    }),
  });
  const wrap = document.createElement('div');
  wrap.append(control.group, basis.group);
  /** @param {import('../core/types.js').Geometry} next */
  const show = (next) => {
    control.select(next.fold ?? 0);
    basis.select(next.foldSized ?? 'panel');
    basis.group.hidden = !next.fold;
  };
  show(geometry);
  return {
    group: wrap,
    /** @param {import('../core/types.js').Geometry} next */
    sync(next) { current = next; show(next); },
  };
}
