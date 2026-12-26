import { svg, text, line, rect, dot, path, fmt, dragX, dragY, pick } from './figure.js';
import { el, linePath } from '../lib/plot.js';
import { condition, tailWeight } from './theory.js';

/** @typedef {{[K in keyof typeof import('./theory.js').models]: typeof import('./theory.js').models[K]['run']}} Runs */
const blue = 'var(--a)', orange = 'var(--b)', green = 'var(--c)', muted = 'var(--muted)';
const ink = 'var(--ink)', border = 'var(--border)', cool = 'var(--a-soft)', warm = 'var(--b-soft)';
/** @param {number} x @param {number} y @param {string} s */
const heading = (x, y, s, anchor = 'start') => text(x, y, s, anchor, ink, 15, 650);
/** @param {number} cx @param {number} cy @param {number} r @param {string} stroke */
const ring = (cx, cy, r, stroke, fill = 'none', dash = '') =>
  el('circle', { cx, cy, r, stroke, fill, 'stroke-width': 2, 'stroke-dasharray': dash || null });
/** @param {(t: number) => [number, number]} point */
const curve = (point, n = 150) => linePath(Array.from({ length: n + 1 }, (_, i) => point(i / n)));

/** @param {Parameters<Runs['margins']>[0]} p @param {ReturnType<Runs['margins']>} r */
export function margins(p, r) {
  /** @param {number} v */
  const value = v => fmt(v, 2).replace(/\.00$/, '');
  let marks = '';
  for (const [panel, matrix] of [r.cells, r.interaction].entries()) {
    const left = 26 + 244 * panel;
    marks += heading(left + 80, 20, panel ? 'Interaction' : 'Score changes', 'middle')
      + text(left + 183, 48, 'Avg', 'middle', muted)
      + text(left - 8, 171, 'Avg', 'middle', muted);
    for (const [i, row] of matrix.entries()) {
      const y = 79 + i * 47;
      marks += heading(left - 12, y + 5, 'AB'[i], 'middle')
        + text(left + 183, y + 5, value(row.reduce((a, b) => a + b) / 3), 'middle', muted);
      for (const [j, v] of row.entries()) {
        const x = left + 26 + j * 52;
        if (i === 0) {
          marks += heading(x, 48, String(j + 1), 'middle')
            + text(x, 171, value((v + matrix[1][j]) / 2), 'middle', muted);
        }
        const selected = i === r.row && j === r.column;
        if (selected) marks += el('rect', { x: x - 24, y: y - 21, width: 48, height: 42,
          rx: 5, fill: 'none', stroke: ink, 'stroke-width': 2 });
        marks += pick('cell', 'AB'[i] + (j + 1),
          rect(x - 23, y - 20, 46, 40, Math.abs(v) < 1e-9 ? 'var(--surface-2)' : v > 0 ? cool : warm, 3)
          + text(x, y + 5, value(v), 'middle', ink, 15, selected ? 700 : 500));
      }
    }
  }
  const selected = r.interaction[r.row][r.column];
  marks += line(240, 6, 240, 181, border) + line(8, 194, 472, 194, border);
  const terms = [p.change, r.grand, r.rows[r.row], r.columns[r.column], selected];
  const labels = ['Cell ' + p.cell, 'Grand', 'Row ' + p.cell[0], 'Site ' + p.cell[1], 'Interaction'];
  for (const [i, x] of [39, 130, 220, 311, 424].entries()) {
    marks += text(x, 223, labels[i], 'middle', muted) + text(x, 253, value(terms[i]), 'middle', ink, 18, 650);
    if (i) marks += text([0, 84, 175, 265, 360][i], 253, i === 1 ? '=' : '+', 'middle', muted, 18);
  }
  return svg(270, 'Score changes and double-centered values. Cell ' + p.cell + ' changes by '
    + value(p.change) + '. Its interaction is ' + value(selected) + '. Interaction margins average to zero.', marks);
}

/** @param {Parameters<Runs['row-split']>[0]} p @param {ReturnType<Runs['row-split']>} r */
export function rowSplit(p, r) {
  const sd = Math.sqrt(r.variance), predictive = Math.sqrt(r.predictiveVariance);
  /** @param {number} t */
  const x = t => 240 + t * 35;
  let marks = '';
  for (let t = -6; t <= 6; t += 2) {
    marks += line(x(t), 34, x(t), 276, t ? border : muted, 1, t ? '' : '3 3')
      + text(x(t), 296, fmt(t, 0), 'middle', muted);
  }
  for (const [i, name] of ['Population row effect', 'Average interaction', 'Contrast in a new setting'].entries()) {
    const m = i === 1 ? r.d - r.mean : r.mean;
    const y = 55 + 101 * i, spread = i === 2 ? predictive : sd;
    const color = [blue, orange, green][i];
    marks += heading(12, y - 31, name) + text(468, y - 31, 'SD ' + fmt(spread), 'end', muted)
      + line(x(m - 1.96 * spread), y, x(m + 1.96 * spread), y, color, 6)
      + line(x(m), y - 10, x(m), y + 10, ink, 2);
    if (i < 2) {
      const value = i ? r.interaction : r.row;
      const offset = (i ? -1 : 1) * 2.5 * sd;
      // Leave the interval and mean tick visible even when the spread is tiny.
      const handleY = y + 30;
      marks += line(x(value), y + 7, x(value), handleY, ink, 1.5)
        + dot(x(value), handleY, 6, ink)
        + dragX('z', x(m - offset), x(m + offset), x(value), handleY, 19);
    }
  }
  return svg(335, 'Central 95% intervals with a tick at each mean. The selected row and interaction contributions move in opposite directions.',
    marks + heading(240, 323, 'Selected pair     ' + fmt(r.row) + '  +  (' + fmt(r.interaction) + ')  =  1.30', 'middle'));
}

/** @param {Parameters<Runs['tensor']>[0]} p @param {ReturnType<Runs['tensor']>} r */
export function tensor(p, r) {
  const terms = r.contributions;
  const gap = Math.min(52, 256 / terms.length);
  let marks = '';
  for (const [i, block] of ['mean', '1', '2', '3', '12', '13', '23', '123'].entries()) {
    const x = 6 + 59 * i, selected = p.block === block;
    marks += pick('block', block, rect(x, 3, 54, 35, selected ? ink : 'var(--surface-2)', 6)
      + text(x + 27, 26, block === 'mean' ? 'Mean' : block, 'middle', selected ? 'var(--surface)' : ink, 15, 650));
  }
  marks += heading(10, 65, 'Source') + heading(85, 65, 'Copies') + heading(158, 65, 'Variance share')
    + heading(363, 65, 'Prior', 'end') + heading(467, 65, 'Adjusted', 'end');
  for (const [i, t] of terms.entries()) {
    const y = 85 + gap * (i + 0.5);
    marks += line(10, y - gap / 2, 470, y - gap / 2)
      + text(10, y + 5, t.term === 'mean' ? 'Intercept' : t.term)
      + text(112, y + 5, t.copies, 'middle') + rect(158, y - 6, 85, 12, cool, 3)
      + rect(158, y - 6, 85 * t.share, 12, blue, 3)
      + text(304, y + 5, fmt(t.share * 100, 1) + '%', 'end')
      + text(363, y + 5, fmt(t.prior), 'end', muted)
      + text(383, y + 5, '→', 'middle', muted) + text(467, y + 5, fmt(t.value), 'end');
  }
  const foot = gap * terms.length + 85;
  return svg(foot + 69, 'Variance shares determine how much each source moves. The corrected contributions sum to the fitted coordinate.',
    marks + rect(5, foot, 470, 34, cool, 4) + heading(10, foot + 22, 'Total for one coordinate')
    + heading(363, foot + 22, fmt(p.q - r.discrepancy), 'end') + heading(467, foot + 22, fmt(p.q), 'end')
    + text(10, foot + 58, 'Correction to distribute     ' + fmt(r.discrepancy), 'start', muted));
}

/** @param {Parameters<Runs['softmax-shift']>[0]} p @param {ReturnType<Runs['softmax-shift']>} r */
export function shift(p, r) {
  const x = (/** @type {number} */ v) => 145 + v * 27, y = (/** @type {number} */ v) => 145 - v * 27;
  const ellipse = curve(t => {
    const a = 2 * Math.sqrt(p.first) * Math.cos(2 * Math.PI * t);
    const b = 2 * Math.sqrt(p.second) * Math.sin(2 * Math.PI * t);
    return [x((a - b) / Math.SQRT2), y((a + b) / Math.SQRT2)];
  });
  const cx = x(p.contrast), sd = Math.sqrt(r.conditionalVariance), m = r.conditionalMean;
  return svg(307, 'A tilted Gaussian prior ellipse in contrast and common coordinates. A vertical slice fixes the contrast while the selected common shift moves freely.',
    heading(12, 19, 'Common coordinate') + path(ellipse, blue, 2, cool)
    + line(20, 145, 270, 145, muted) + line(145, 25, 145, 265, muted)
    + [-4, -2, 0, 2, 4].map(t => text(x(t), 281, fmt(t, 0), 'middle', muted)
      + (t ? text(29, y(t) + 5, fmt(t, 0), 'end', muted) : '')).join('')
    + text(145, 301, 'Contrast', 'middle')
    + line(cx, 25, cx, 265, ink, 1.5, '4 4')
    + dragX('contrast', x(-2), x(2), cx, 41)
    + line(cx, y(m + sd), cx, y(m - sd), orange, 7) + line(cx - 8, y(m), cx + 8, y(m), ink, 2)
    + dot(cx, y(Math.SQRT2 * p.shift), 6, ink)
    + dragY('shift', y(-2 * Math.SQRT2), y(2 * Math.SQRT2), cx, y(Math.SQRT2 * p.shift))
    + heading(293, 46, 'First probability')
    + text(293, 82, fmt(100 * r.probability, 1) + '%', 'start', ink, 30, 600)
    + text(293, 112, 'Logits   ' + r.logits.map(t => fmt(t)).join(', '))
    + line(293, 135, 470, 135)
    + line(294, 163, 314, 163, blue, 3) + text(322, 168, 'Prior at radius 2')
    + line(294, 196, 314, 196, orange, 6) + text(322, 201, 'Mean ± 1 SD')
    + dot(304, 229, 6, ink) + text(322, 234, 'Selected shift')
    + text(293, 271, 'Conditional mean')
    + heading(293, 294, fmt(m) + '   ±   ' + fmt(sd)));
}

/** @param {Parameters<Runs['conditioning']>[0]} p @param {ReturnType<Runs['conditioning']>} r */
export function conditioning(p, r) {
  /** @param {number} n */
  const x = n => 78 + 379 * Math.log(n) / Math.log(500);
  /** @param {number} k */
  const y = k => 241 - 41 * Math.log10(k);
  let marks = '';
  for (let i = 0; i <= 5; i++) {
    marks += line(x(1), y(10 ** i), x(500), y(10 ** i)) + text(71, y(10 ** i) + 5, (10 ** i).toLocaleString('en-US'), 'end', muted);
  }
  for (const n of [1, 3, 10, 30, 100, 500]) {
    marks += text(x(n), 263, n, 'middle', muted);
  }
  marks += line(x(p.replicates), 36, x(p.replicates), 241, muted, 1.3, '4 4');
  for (const [key, name, color] of /** @type {const} */ ([['popBound', 'POP ≥ ', orange], ['s2zCondition', 'S2Z = ', blue]])) {
    const left = key === 'popBound' ? 18 : 268;
    marks += path(curve(t => {
      const n = 500 ** t;
      return [x(n), y(condition(n, p.variance)[key])];
    }), color, 3) + dot(x(p.replicates), y(r[key]), 6, color)
      + line(left, 12, left + 24, 12, color, 4)
      + heading(left + 34, 17, name + fmt(r[key], key === 'popBound' ? 1 : 3));
  }
  return svg(301, 'Both axes use logarithms. The population bound increases as the contrast condition number approaches one.',
    marks + dragX('replicates', x(1), x(500), x(p.replicates), y(r.popBound), 18, 'log')
    + text(261, 291, 'Observations per cell', 'middle'));
}

/** @param {Parameters<Runs['elliptical']>[0]} p @param {ReturnType<Runs['elliptical']>} r */
export function elliptical(p, r) {
  const x = (/** @type {number} */ u) => 136 + 81 * u, y = (/** @type {number} */ d) => 215 - 214 * d;
  /** @param {number} u */
  const density = u => p.law === 'gaussian' ? Math.exp(-0.5 * u ** 2) / Math.sqrt(2 * Math.PI)
    : p.law === 'sphere' ? 0.5 : 0.75 * (1 - u ** 2);
  // Use the Gaussian 90% radius (about 2.15) to fit all laws on one scale.
  const k = 43;
  const px = 360 + k * r.residual[0], py = 135 - k * r.residual[1];
  const boundary = Math.sqrt(1 - p.fitted ** 2);
  return svg(296, 'The left panel gives density along the fitted coordinate from minus one to one. The right panel shows a residual at the median radius and chosen angle on a fixed scale.',
    heading(136, 20, 'Fitted density', 'middle') + heading(360, 20, 'Omitted plane', 'middle')
    + line(x(-1), 215, x(1), 215, muted) + line(x(-1), 45, x(-1), 215, muted)
    + [0, 0.25, 0.5, 0.75].map(t => text(37, y(t) + 5, fmt(t, 2), 'end', muted)).join('')
    + [-1, 0, 1].map(t => text(x(t), 236, fmt(t, 0), 'middle', muted)).join('')
    + path(curve(t => [x(2 * t - 1), y(density(2 * t - 1))]), blue, 3)
    + line(x(p.fitted), 215, x(p.fitted), y(r.density), ink, 1.5, '4 3') + dot(x(p.fitted), y(r.density), 6, ink)
    + dragX('fitted', x(-0.99), x(0.99), x(p.fitted), y(r.density), 17)
    + line(252, 135, 468, 135) + line(360, 35, 360, 230)
    + line(307, 238, 307 + k, 238, muted, 2)
    + [307, 307 + k].map(u => line(u, 234, u, 242, muted, 2)).join('')
    + text(358, 243, '1 unit', 'start', muted)
    + (p.law === 'gaussian' ? '' : ring(360, 135, k * boundary, blue, p.law === 'ball' ? cool : 'none'))
    + (p.law === 'sphere' ? '' : ring(360, 135, k * r.radius90, muted, 'none', '4 4'))
    + line(360, 135, px, py, orange, 3) + dot(px, py, 6, ink)
    + text(136, 264, 'Density ' + fmt(r.density, 3), 'middle')
    + text(360, 264, 'Median radius ' + fmt(r.radius, 3), 'middle')
    + text(360, 287, p.law === 'sphere' ? 'Only the rim is possible' : 'Dashed ring encloses 90%', 'middle', muted));
}

/** @param {Parameters<Runs['sparse-cells']>[0]} p @param {ReturnType<Runs['sparse-cells']>} r */
export function sparseCells(p, r) {
  let marks = '';
  for (const [i, amplitude] of [r.x, r.y].entries()) {
    const x = i * 240;
    let cube = rect(x + 5, 2, 230, 157, 'transparent')
      + heading(x + 120, 22, 'Cube ' + (i + 1) + '    ·    ' + fmt(amplitude) + ' s', 'middle');
    for (let face = 0; face < 2; face++) {
      const left = x + 19 + 106 * face;
      cube += text(left + 47, 49, 'Slice ' + (face + 1), 'middle', muted);
      for (let j = 0; j < 4; j++) {
        const positive = (j % 2 + (j >> 1) + face) % 2 === 0;
        const px = left + (j % 2) * 48, py = 61 + (j >> 1) * 48;
        cube += rect(px, py, 45, 45, 'var(--surface-2)', 5)
          + el('rect', { x: px, y: py, width: 45, height: 45, rx: 5, fill: positive ? blue : orange, opacity: amplitude / 1.5 })
          + text(px + 22.5, py + 30, amplitude < 1e-10 ? '0' : positive ? '+' : '−', 'middle', ink, 22, 650);
      }
    }
    marks += pick('angle', 90 * i, cube);
  }
  return svg(270, 'Two alternating two-by-two-by-two cubes with zero margins. Density ratios compare this allocation with equal amplitudes.',
    marks + line(240, 10, 240, 161)
    + heading(12, 187, 'Density relative to an even split')
    + rect(10, 200, 460, 29, cool, 3) + text(18, 220, 'Kernels on cells') + heading(461, 220, fmt(r.densityRatio) + ' ×', 'end')
    + rect(10, 235, 460, 29, warm, 3) + text(18, 255, 'Kernels on rotated coordinates')
    + heading(461, 255, fmt(r.coefficientRatio) + ' ×', 'end'));
}

/** @param {Parameters<Runs['completion']>[0]} p @param {ReturnType<Runs['completion']>} r */
export function completion(p, r) {
  /** @type {[string, number[], number[]][]} */
  const layers = [
    ['Fitted', r.gamma, r.logits],
    ['Population', r.cells, r.populationLogits],
  ];
  let marks = '';
  for (const [i, [label, cells, logits]] of layers.entries()) {
    const y = 23 + i * 125;
    marks += heading(8, y, label) + text(10, y + 47, 'Interaction') + text(10, y + 83, 'Total logit');
    for (let j = 0; j < 4; j++) {
      const x = 111 + j * 91;
      marks += text(x + 42, y, 'Cell ' + (j + 1), 'middle', muted)
        + rect(x, y + 24, 85, 36, i ? warm : cool, 4)
        + text(x + 42, y + 47, fmt(cells[j]), 'middle')
        + text(x + 42, y + 83, fmt(logits[j]), 'middle');
    }
  }
  marks += line(8, 120, 471, 120) + line(8, 247, 471, 247)
    + heading(8, 278, 'Both fits') + text(8, 302, 'Probability');
  for (const [j, probability] of r.probabilities.entries()) {
    const x = 111 + j * 91;
    marks += text(x + 42, 278, fmt(probability * 100, 1) + '%', 'middle')
      + rect(x, 292, 85, 10, 'var(--surface-2)', 3) + rect(x, 292, 85 * probability, 10, green, 3);
  }
  // The row coordinate is shared between the population coefficient and the
  // row margin. Sliding one contribution leaves their sum at 0.5.
  const margin = p.scale * p.h, x = 240 + 100 * p.h;
  marks += line(8, 317, 471, 317) + heading(10, 343, 'Row coefficient + margin')
    + text(470, 343, fmt(r.populationLower[0]) + ' + (' + fmt(margin) + ') = 0.50', 'end')
    + line(40, 367, 440, 367, border, 4) + line(240, 367, x, 367, orange, 5)
    + line(240, 358, 240, 376, muted) + dot(x, 367, 6, ink)
    + dragX('h', 40, 440, x, 367, 18)
    + text(40, 393, fmt(-2 * p.scale), 'middle', muted)
    + text(240, 393, 'Row margin', 'middle', muted)
    + text(440, 393, fmt(2 * p.scale), 'middle', muted);
  return svg(404, 'The four population interaction cells differ from the fitted ones. All four logits move by the same amount, preserving probabilities.', marks);
}

/** @param {Parameters<Runs['independent-cells']>[0]} p @param {ReturnType<Runs['independent-cells']>} r */
export function independentCells(p, r) {
  /** @param {number} t */
  const x = t => 61 + 395 * Math.log10(t) / 2;
  const scale = (2 * p.scale) ** 3;
  /** @param {number} weight */
  const y = weight => 224 - 177 * weight / scale;
  let marks = heading(12, 22, 'Second moment per log unit, divided by (2s)³');
  for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    marks += line(x(1), y(f * scale), x(100), y(f * scale)) + text(43, y(f * scale) + 5, fmt(f), 'end', muted);
  }
  for (const t of [1, 2, 5, 10, 20, 50, 100]) {
    marks += text(x(t), 246, t, 'middle', muted);
  }
  /** @param {number} count */
  const profile = count => curve(u => [x(100 ** u), y(tailWeight(100 ** u, count, p.scale))]);
  return svg(318, 'On equal logarithmic intervals, the second moment keeps accumulating for a sampling zero. Even one count suppresses the negative tail.',
    marks + path(profile(p.count || 1), orange, 3) + path(profile(0), blue, 3)
    + line(x(p.distance), 47, x(p.distance), 224, muted, 1.5, '3 4') + dot(x(p.distance), y(r.weight), 6, ink)
    + dragX('distance', x(1), x(100), x(p.distance), y(r.weight), 18, 'log')
    + text(253, 271, 'Distance into the negative tail', 'middle')
    + pick('count', 0, rect(18, 281, 144, 34, p.count ? 'var(--surface-2)' : cool, 6)
      + line(30, 298, 55, 298, blue, 4) + text(64, 303, 'Zero counts'))
    + pick('count', p.count || 1, rect(168, 281, 144, 34, p.count ? warm : 'var(--surface-2)', 6)
      + line(180, 298, 205, 298, orange, 4) + text(214, 303, p.count > 1 ? p.count + ' counts' : 'One count'))
    + dot(354, 298, 6, ink) + text(366, 303, 'Selected'));
}

/** @param {Parameters<Runs['partial-scaling']>[0]} p @param {ReturnType<Runs['partial-scaling']>} r */
export function partialScaling(p, r) {
  const [m, n] = r.multipliers;
  const matrices = [[[m, 0], [0, n]], r.groupMatrix];
  const extent = Math.max(...matrices.flat().map(([a, b]) => Math.abs(a) + Math.abs(b)));
  const k = 95 / Math.max(1, extent);
  let marks = '';
  for (const [i, [[a, b], [c, d]]] of matrices.entries()) {
    const x = 120 + 240 * i, y = 136;
    /** @param {number} u @param {number} v */
    const px = (u, v) => x + k * (a * u + b * v);
    /** @param {number} u @param {number} v */
    const py = (u, v) => y - k * (c * u + d * v);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const color = i ? orange : blue;
    marks += heading(x, 21, i ? 'Group weights' : 'Contrast scaling', 'middle')
      + line(x, 33, x, 239) + line(x - 103, y, x + 103, y)
      + path('M' + (x - k) + ' ' + (y - k) + 'h' + 2 * k + 'v' + 2 * k + 'h-' + 2 * k + 'Z', muted, 1.5, 'none', '5 5')
      + path(linePath(corners.map(([u, v]) => [px(u, v), py(u, v)])) + 'Z', color, 2, i ? warm : cool)
      + line(x, y, px(1, 0), py(1, 0), ink, 2) + dot(px(1, 0), py(1, 0), 4, ink)
      + text(x, 263, 'Area ratio   ' + fmt(i ? r.groupJacobian : r.contrastJacobian, 3), 'middle');
  }
  const x = 28 + 424 * (p.n - 1) / 47, equal = 28 + 424 * 11 / 47;
  return svg(397, 'The same square of raw coordinates transforms into a rectangle or a parallelogram. Black lines show where the first coordinate goes.',
    marks + text(240, 293, 'Dashed square in raw units     ·     Dot from (1, 0)', 'middle', muted)
    + line(12, 309, 468, 309) + heading(12, 333, 'Group one size    ' + p.n)
    + text(468, 333, 'Other groups    12 each', 'end', muted)
    + line(28, 355, 452, 355, border, 4) + line(equal, 355, x, 355, orange, 5)
    + line(equal, 346, equal, 364, muted) + dot(x, 355, 6, ink)
    + dragX('n', 28, 452, x, 355, 18)
    + text(28, 383, '1', 'middle', muted) + text(equal, 383, '12 · equal', 'middle', muted)
    + text(452, 383, '48', 'middle', muted));
}
