import { svg, text, line, dot, rect, path, fmt } from './figure.js';
import { scaleLinear, linePath, niceTicks } from '../lib/plot.js';
import { dnorm } from '../lib/normal.js';
import { models } from './one.js';

const a = 'var(--a)', b = 'var(--b)', c = 'var(--c)';
const ink = 'var(--ink)', muted = 'var(--muted)', grid = 'var(--grid)';

/** @param {number} value */
const signed = value => (value > 0.0001 ? '+' : '') + fmt(value, 1);

/** @param {any} p @param {ReturnType<typeof models.sweep.run>} r */
export function sweepFigure(p, r) {
  const x = scaleLinear([50, 90], [82, 394]);
  const pop = x(r.alpha), grand = x(r.theta);
  let marks = text(6, 25, 'School', 'start', muted)
    + text(474, 25, 'Effect', 'end', muted)
    + rect(Math.min(pop, grand), 41, Math.abs(pop - grand), 203, 'var(--a-soft)', 3);
  for (const tick of [50, 60, 70, 80, 90]) {
    marks += line(x(tick), 41, x(tick), 244, grid)
      + text(x(tick), 264, String(tick), 'middle', muted);
  }
  marks += line(pop, 35, pop, 244, b, 2, '5 4') + line(grand, 41, grand, 244, a, 2)
    + text(pop, 25, 'Population  ' + fmt(r.alpha, 1), 'middle', b, 16, 650)
    + text(grand, 292, 'School average  ' + fmt(r.theta, 1), 'middle', a, 16, 650);
  r.scores.forEach((score, i) => {
    const y = 60 + i * 41;
    marks += text(7, y + 5, 'ABCDE'[i], 'start', ink, 16, 650)
      + text(28, y + 5, '× ' + r.counts[i], 'start', muted)
      + line(x(50), y, x(90), y, grid)
      + line(pop, y, x(score), y, b, 5)
      + dot(pop, y, 4, b)
      + dot(x(score), y, 16, 'var(--surface)')
      + dot(x(score), y, 14, ink)
      + text(x(score), y + 5, String(score), 'middle', 'var(--surface)', 14, 650)
      + text(474, y + 5, signed(r.effects[i]), 'end', b, 16, 600);
  });
  return svg(302, 'Fixed school scores and deviations from population mean ' + fmt(r.alpha, 1)
    + '. School average 73. Pupil counts at left.', marks);
}

/** @param {number} x @param {number} y @param {number[][]} matrix @param {number} size */
function matrixGrid(x, y, matrix, size) {
  const peak = Math.max(...matrix.flat().map(Math.abs), 1);
  let marks = '';
  matrix.forEach((row, i) => row.forEach((v, j) => {
    const left = x + size * (j - row.length / 2);
    const top = y + size * i;
    const color = v < 0 ? b : a;
    const label = fmt(v, 2).replace(/\.00$/, '').replace(/^−0\./, '−.');
    marks += rect(left + 1, top + 1, size - 2, size - 2, 'var(--surface-2)', 4)
      + '<g opacity="' + (0.38 * Math.abs(v) / peak) + '">' +
        rect(left + 1, top + 1, size - 2, size - 2, color, 4) + '</g>'
      + text(left + size / 2, top + size / 2 + 5, label, 'middle', ink, 14, 500);
  }));
  return marks;
}

/** @param {any} p @param {ReturnType<typeof models.contrasts.run>} r */
export function contrastsFigure(p, r) {
  const left = r.interaction ?? r.Q;
  const height = 50 + p.groups * 46;
  const titles = r.interaction ? ['Interaction', 'Cov. with last cell'] : ['Map into groups', 'Group covariance'];
  return svg(height, titles.join(' and ') + '. Blue values are positive and orange values are negative.',
    text(117, 23, titles[0], 'middle', ink, 16, 600)
    + text(359, 23, titles[1], 'middle', ink, 16, 600)
    + matrixGrid(117, 37, left, 46) + matrixGrid(359, 37, r.covariance, 46));
}

/** @param {number} lo @param {number} hi @param {number} height
 * @param {{m:number,sd:number,color:string,dashed:boolean}[]} densities
 * @param {number} width @param {number} [draw] */
function normals(lo, hi, height, densities, width, draw) {
  const x = scaleLinear([lo, hi], [18, width - 15]);
  const max = Math.max(...densities.map(d => dnorm(d.m, d.m, d.sd)));
  const y = scaleLinear([0, max], [height, 66]);
  let marks = line(x(lo), height, x(hi), height, muted);
  for (const t of niceTicks(lo, hi, width > 300 ? 6 : 4)) {
    marks += line(x(t), y(0), x(t), y(max), grid)
      + text(x(t), height + 21, String(t), 'middle', muted);
  }
  densities.forEach(({ m, sd, color, dashed }) => {
    /** @type {[number, number][]} */
    const points = Array.from({ length: 301 }, (_, i) => {
      const v = lo + i / 300 * (hi - lo);
      return [x(v), y(dnorm(v, m, sd))];
    });
    const curve = linePath(points);
    if (!dashed) {
      const underCurve = curve + 'L' + x(hi) + ' ' + height + 'L' + x(lo) + ' ' + height + 'Z';
      marks += '<g opacity="0.13">' + path(underCurve, color, 0, color) + '</g>';
    }
    marks += path(curve, color, 2.8, 'none', dashed ? '6 4' : '');
    if (draw != null && !dashed) {
      const top = y(dnorm(draw, m, sd));
      marks += line(x(draw), top, x(draw), height, b, 2.5) + dot(x(draw), top, 6, b);
    }
  });
  return marks;
}

/** @param {any} p @param {ReturnType<typeof models.recover.run>} r */
export function recoverFigure(p, r) {
  const sd = Math.sqrt(r.shiftVariance);
  const lo = Math.min(-3.3 * sd, r.conditionalMean - 3.3 * r.conditionalSD);
  const hi = Math.max(3.3 * sd, r.conditionalMean + 3.3 * r.conditionalSD);
  return svg(287, 'Shift densities on one scale. Conditional mean ' + fmt(r.conditionalMean)
    + ', SD ' + fmt(r.conditionalSD) + ', example shift ' + fmt(r.shift),
    line(12, 24, 42, 24, muted, 3, '6 4') + text(49, 29, 'Prior')
    + line(136, 24, 166, 24, a, 3) + text(174, 29, 'Conditional')
    + dot(329, 24, 6, b) + text(343, 29, 'Draw  ' + fmt(r.shift))
    + normals(lo, hi, 222, [
      { m: 0, sd, color: muted, dashed: true },
      { m: r.conditionalMean, sd: r.conditionalSD, color: a, dashed: false },
    ], 480, r.shift)
    + text(240, 273, 'Mean deviation across groups', 'middle', muted));
}

/** @param {any} p @param {ReturnType<typeof models.together.run>} r */
export function togetherFigure(p, r) {
  const [h, k] = r.conditionalMean;
  const [xx, xy] = r.covariance[0], yy = r.covariance[1][1];
  const extent = Math.max(2.5, ...r.means.slice(0, 2).map(x => Math.abs(x) + 0.3),
    Math.abs(h) + 2.2 * Math.sqrt(xx), Math.abs(k) + 2.2 * Math.sqrt(yy));
  const x = scaleLinear([-extent, extent], [43, 287]);
  const y = scaleLinear([-extent, extent], [268, 24]);
  let marks = text(165, 300, 'Shift A', 'middle', muted) + text(8, 17, 'Shift B', 'start', muted);
  for (const t of [-2, -1, 0, 1, 2]) {
    marks += line(x(t), 24, x(t), 268, t ? grid : muted)
      + line(43, y(t), 287, y(t), t ? grid : muted)
      + text(x(t), 282, String(t), 'middle', muted)
      + text(32, y(t) + 5, String(t), 'end', muted);
  }
  for (const radius of [1, 2]) {
    /** @type {[number, number][]} */
    const points = Array.from({ length: 101 }, (_, i) => {
      const angle = i * Math.PI / 50, u = radius * Math.cos(angle), v = radius * Math.sin(angle);
      return [x(h + u * Math.sqrt(xx)), y(k + u * xy / Math.sqrt(xx) + v * Math.sqrt(yy - xy ** 2 / xx))];
    });
    marks += '<g fill-opacity="0.12">' + path(linePath(points), a, 1.5, a) + '</g>';
  }
  const [u, v] = r.priorMeans, [s, t] = r.means;
  marks += line(x(u), y(v), x(s), y(t), b, 2.5)
    + dot(x(u), y(v), 6, b) + dot(x(u), y(v), 3.5, 'var(--surface)') + dot(x(s), y(t), 6, b)
    + line(308, 37, 330, 37, a, 2) + text(338, 42, 'Joint contours')
    + dot(319, 68, 6, b) + dot(319, 68, 3.5, 'var(--surface)') + text(338, 73, 'Prior draw')
    + dot(319, 99, 6, b) + text(338, 104, 'After correction')
    + line(308, 125, 472, 125)
    + text(308, 152, 'Recovered shifts', 'start', ink, 16, 600);
  ['A intercept', 'B intercept', 'B slope'].forEach((name, i) => {
    marks += text(308, 184 + 32 * i, name) + text(472, 184 + 32 * i, fmt(r.means[i]), 'end', b, 15, 650);
  });
  return svg(310, 'Conditional contours of the two intercept shifts with the correction from a prior draw.', marks);
}

/** @param {any} p @param {ReturnType<typeof models.scales.run>} r */
export function scalesFigure(p, r) {
  return svg(240, 'Conditional shift density and the three by three Fisher matrix for group log standard deviations.',
    text(125, 24, 'Shift density', 'middle', ink, 16, 600)
    + normals(-2.5, 2.5, 194, [
      { m: r.conditionalMean, sd: r.conditionalSD, color: a, dashed: false },
    ], 252)
    + text(368, 24, 'Log-SD information', 'middle', ink, 16, 600)
    + matrixGrid(368, 45, r.fisher, 54)
    + text(368, 231, 'Groups 1, 2, 3', 'middle', muted));
}

/** @param {any} p @param {ReturnType<typeof models.information.run>} r */
export function informationFigure(p, r) {
  let marks = '';
  const max = Math.max(r.conventional, 0.001);
  const rows = [
    { title: 'Cross term', values: [r.conventional, r.swept], limit: max },
    { title: 'Squared multiple correlation', values: [r.conventionalR2, r.sweptR2], limit: 1 },
  ];
  rows.forEach(({ title, values, limit }, i) => {
    const y = 24 + i * 128;
    marks += text(8, y, title, 'start', ink, 16, 600);
    values.forEach((v, j) => {
      const color = j ? a : b, y0 = y + 28 + j * 37;
      marks += text(8, y0 + 5, j ? 'Swept' : 'Original')
        + rect(84, y0 - 8, 302, 16, 'var(--surface-2)', 4)
        + rect(84, y0 - 8, 302 * v / limit, 16, color, 4)
        + text(470, y0 + 5, fmt(v, i ? 4 : 3), 'end', color, 15, 650);
    });
  });
  return svg(244, 'Cross term and squared multiple correlation before and after sweeping.', marks);
}

/** @param {any} p @param {ReturnType<typeof models.centering.run>} r */
export function centeringFigure(p, r) {
  const extent = Math.ceil(Math.max(...[...r.raw, ...r.scaled, ...r.contrasts].map(Math.abs)));
  const scale = scaleLinear([-extent, extent], [245, 48]);
  const cols = [74, 247, 420];
  let marks = line(40, scale(0), 454, scale(0), muted, 1, '4 4');
  ['Input', 'Scaled', 'Recentered'].forEach((name, i) => {
    marks += text(cols[i], 22, name, 'middle', ink, 16, 600);
  });
  for (const t of niceTicks(-extent, extent, 5)) {
    marks += (t ? line(40, scale(t), 454, scale(t), grid) : '')
      + text(29, scale(t) + 5, String(t), 'end', muted);
  }
  r.raw.forEach((u, i) => {
    const color = [a, c, b][i];
    const values = [u, r.scaled[i], r.contrasts[i]];
    marks += path(linePath(values.map((v, j) => [cols[j], scale(v)])), color, 2.8);
    values.forEach((v, j) => { marks += dot(cols[j], scale(v), 5, color); });
    marks += dot(24 + 155 * i, 280, 5, color)
      + text(38 + 155 * i, 285, 'Group ' + (i + 1) + '   ' + fmt(r.contrasts[i]), 'start', ink, 14, 600);
  });
  return svg(302, 'Three group contrasts through the scaling and recentering steps. Dashed line marks zero.', marks);
}
