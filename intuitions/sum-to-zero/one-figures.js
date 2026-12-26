import { svg, text, line, dot, rect, path, fmt, dragX, pick } from './figure.js';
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
  const { min, max } = models.sweep.controls.shift;
  let marks = text(6, 25, 'School', 'start', muted)
    + text(474, 25, 'Effect', 'end', muted)
    + rect(Math.min(pop, grand), 41, Math.abs(pop - grand), 203, 'var(--a-soft)', 3);
  for (const tick of [50, 60, 70, 80, 90]) {
    marks += line(x(tick), 41, x(tick), 244, grid)
      + text(x(tick), 264, String(tick), 'middle', muted);
  }
  marks += line(pop, 43, pop, 244, b, 2, '5 4') + line(grand, 41, grand, 244, a, 2)
    + `<g data-drag="shift" data-axis="x" data-min="${x(r.theta - min)}" data-max="${x(r.theta - max)}">`
    + rect(pop - 10, 43, 20, 200, 'transparent') + '</g>'
    + text(pop, 25, 'Population  ' + fmt(r.alpha, 1), 'middle', b, 16, 650)
    + text(grand, 292, 'School average  ' + fmt(r.theta, 1), 'middle', a, 16, 650)
    + dot(pop, 43, 5, b);
  r.scores.forEach((score, i) => {
    const y = 71 + i * 39, shift = r.theta - score;
    const symbol = dot(x(score), y, 16, 'var(--surface)') + dot(x(score), y, 14, ink)
      + text(x(score), y + 5, String(score), 'middle', 'var(--surface)', 14, 650);
    marks += text(7, y + 5, 'ABCDE'[i], 'start', ink, 16, 650)
      + text(28, y + 5, '× ' + r.counts[i], 'start', muted)
      + line(x(50), y, x(90), y, grid)
      + line(pop, y, x(score), y, b, 5)
      + dot(pop, y, 4, b)
      + (shift >= min && shift <= max ? pick('shift', shift, symbol) : symbol)
      + text(474, y + 5, signed(r.effects[i]), 'end', b, 16, 600);
  });
  marks += dragX('shift', x(r.theta - min), x(r.theta - max), pop, 43, 17);
  const pupil = x(r.pupilMean);
  marks += line(82, 314, 394, 314, grid) + line(grand, 306, grand, 322, a, 2)
    + line(grand, 314, pupil, 314, c, 3) + dot(pupil, 314, 6, c)
    + text(pupil, 341, 'Pupil average  ' + fmt(r.pupilMean, 1), 'middle', ink, 16, 650);
  return svg(351, 'Fixed school scores and deviations from population mean ' + fmt(r.alpha, 1)
    + '. School average 73. Pupil average ' + fmt(r.pupilMean, 1) + '. Pupil counts at left.', marks);
}

/** @param {any} p @param {ReturnType<typeof models.ridge.run>} r */
export function ridgeFigure(p, r) {
  let marks = '';
  for (const [i, t] of [r.pop, r.s2z].entries()) {
    const cx = i ? 361 : 119, cy = 157;
    const extent = 2.4 / Math.sqrt(t.slow), scale = 100 / extent;
    const cos = Math.cos(t.angle), sin = Math.sin(t.angle);
    marks += text(cx, 17, i ? 'S2Z' : 'POP', 'middle', ink, 16, 650)
      + text(cx, 39, i ? 'Scaled contrast' : 'Mean deviation', 'middle', muted)
      + line(cx - 101, cy, cx + 101, cy, grid) + line(cx, cy - 101, cx, cy + 101, grid);
    for (const radius of [2, 1]) {
      /** @type {[number,number][]} */
      const curve = Array.from({ length: 121 }, (_, k) => {
        const phase = k * Math.PI / 60;
        const v = scale * radius * Math.cos(phase) / Math.sqrt(t.fast);
        const w = scale * radius * Math.sin(phase) / Math.sqrt(t.slow);
        return [cx + v * cos - w * sin, cy - v * sin - w * cos];
      });
      marks += path(linePath(curve), a, 1.5, 'var(--a-soft)');
    }
    if (!i) {
      const shift = scale * r.ridgeOffset;
      marks += line(cx - 100 + shift, cy - 100, cx + 100, cy + 100 - shift, muted, 1.6, '5 4');
    }
    /** @type {[number,number][]} */
    const points = t.points.map(([x, y]) => [cx + scale * x, cy - scale * y]);
    const [x, y] = points[points.length - 1];
    marks += path(linePath(points), b, 2.5) + dot(cx, cy, 3.8, ink)
      + dot(x, y, 6.5, 'var(--surface)') + dot(x, y, 5, b)
      + text(cx, 275, i ? 'Fitted mean' : 'Population mean', 'middle', ink, 15, 600)
      + text(cx, 296, 'Both axes ±' + fmt(extent, 1) + ' points', 'middle', muted)
      + text(cx, 325, 'First turn ≈ ' + fmt(t.quarterSteps, 1) + ' steps', 'middle', ink, 16, 650);
  }
  const { min, max } = models.ridge.controls.steps;
  const end = 156 + 298 * (p.steps - min) / (max - min);
  marks += text(10, 363, 'Step ' + p.steps + ' of ' + max, 'start', ink, 15, 600)
    + line(156, 358, 454, 358, grid, 4) + line(156, 358, end, 358, b, 4)
    + dot(end, 358, 5, b) + dragX('steps', 156, 454, end, 358, 19);
  return svg(381, 'Posterior contours around the modes. The dashed line marks equal predictions. After '
    + p.steps + ' leapfrog steps, the fast to slow frequency ratios are ' + fmt(r.pop.frequencyRatio)
    + ' for POP and ' + fmt(r.s2z.frequencyRatio) + ' for S2Z.', marks + line(240, 3, 240, 330, grid));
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

// Look straight down the (1,1,1) direction. Use one fixed orthonormal frame
// for all three maps so that changing a basis cannot turn a circle by scaling.
/** @param {number[][]} Q @param {boolean} isometric */
function contrastPlane(Q, isometric) {
  /** @param {number[]} v @returns {[number, number]} */
  const project = v => [121 + 49 * (v[0] - v[1]) / Math.sqrt(2),
    108 - 49 * (v[0] + v[1] - 2 * v[2]) / Math.sqrt(6)];
  /** @type {[number, number][]} */
  const boundary = Array.from({ length: 121 }, (_, i) => {
    const angle = i * Math.PI / 60;
    return project(Q.map(([v, w]) => v * Math.cos(angle) + w * Math.sin(angle)));
  });
  let marks = path(linePath(boundary), a, 2, 'var(--a-soft)');
  for (const [i, label] of ['A', 'B', 'C'].entries()) {
    const [x, y] = project([0, 1, 2].map(j => j === i ? 2.5 : 0));
    marks += line(121, 108, x, y, muted, 1, '3 4') + text(x, y + 5, label, 'middle', ink, 15, 650);
  }
  for (const k of [0, 1]) {
    const [x, y] = project(Q.map(row => row[k]));
    marks += line(121, 108, x, y, b, 3) + dot(x, y, 4, b);
  }
  return marks + dot(121, 108, 3, ink)
    + text(239, 46, 'The zero-sum plane', 'start', ink, 16, 600)
    + text(239, 74, 'A + B + C = 0', 'start', muted)
    + line(240, 104, 258, 104, b, 3) + text(269, 109, 'Two basis vectors')
    + line(240, 131, 258, 131, a, 3) + text(269, 136, 'Image of a unit circle')
    + text(239, 174, isometric ? 'Lengths stay the same.' : 'The circle stretches.', 'start', ink, 15, 600)
    + line(7, 225, 473, 225, grid);
}

/** @param {any} p @param {ReturnType<typeof models.contrasts.run>} r */
export function contrastsFigure(p, r) {
  const left = r.interaction ?? r.Q;
  const plane = !r.interaction && p.groups === 3;
  const top = plane ? 234 : 0;
  const height = top + 50 + p.groups * 46;
  const titles = r.interaction ? ['Interaction', 'Cov. with last cell'] : ['Map into groups', 'Group covariance'];
  const basis = p.basis === 'helmert' ? 'reflection' : p.basis === 'reflection' ? 'negative' : 'helmert';
  const law = p.law === 'gaussian' ? 'student' : 'gaussian';
  return svg(height, (plane ? 'The zero-sum plane viewed along the shared mean. ' : '') +
    titles.join(' and ') + '. In the matrices blue values are positive and orange values are negative.',
    (plane ? pick('basis', basis, contrastPlane(r.Q, p.basis !== 'negative')) : '')
    + pick('basis', basis, text(117, top + 23, titles[0], 'middle', ink, 16, 600)
      + matrixGrid(117, top + 37, left, 46))
    + pick('law', law, text(359, top + 23, titles[1], 'middle', ink, 16, 600)
      + matrixGrid(359, top + 37, r.covariance, 46)));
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
    const left = Math.max(lo, m - 6 * sd), right = Math.min(hi, m + 6 * sd);
    /** @type {[number, number][]} */
    const points = Array.from({ length: 301 }, (_, i) => {
      const v = left + i / 300 * (right - left);
      return [x(v), y(dnorm(v, m, sd))];
    });
    const curve = linePath(points);
    if (!dashed) {
      const underCurve = curve + 'L' + x(right) + ' ' + height + 'L' + x(left) + ' ' + height + 'Z';
      marks += '<g opacity="0.13">' + path(underCurve, color, 0, color) + '</g>';
    }
    marks += path(curve, color, 2.8, 'none', dashed ? '6 4' : '');
    if (draw != null && !dashed) {
      const top = y(dnorm(draw, m, sd));
      const { min, max } = models.recover.controls.z;
      marks += line(x(draw), top, x(draw), height, b, 2.5) + dot(x(draw), top, 6, b)
        + dragX('z', x(m + min * sd), x(m + max * sd), x(draw), top, 19);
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
    + text(240, 273, 'Mean deviation across schools', 'middle', muted));
}

/** @param {'school'|'pupil'} target @param {ReturnType<typeof models['school-fit']['run']>} r */
function forecast(target, r) {
  const { mean: m, variance } = r.recovered;
  const { exact, school, pupil } = r.prediction;
  const selected = target === 'school' ? 'New school mean' : 'One pupil';
  const sd = Math.sqrt(r.prediction[target]);
  // Keep a common horizontal scale when switching targets. Sample the peak
  // exactly even when the posterior mean is very precise.
  const width = Math.ceil(3.3 * Math.sqrt(pupil));
  let marks = line(12, 21, 45, 21, a, 3, '6 4') + text(53, 26, 'Population mean', 'start', ink, 16, 600)
    + line(248, 21, 281, 21, b, 3) + text(289, 26, selected, 'start', ink, 16, 600)
    + normals(m - width, m + width, 170, [
      { m, sd: Math.sqrt(variance), color: a, dashed: true },
      { m, sd, color: b, dashed: false },
    ], 480)
    + text(240, 215, 'Score in points', 'middle', muted)
    + text(10, 247, 'Target', 'start', muted)
    + text(290, 247, 'SD now', 'end', muted)
    + text(468, 247, 'SD if means known', 'end', muted);
  const rows = /** @type {const} */ ([
    ['intervals', 'Population mean', variance, exact.variance],
    ['school', 'New school mean', school, exact.school],
    ['pupil', 'One pupil', pupil, exact.pupil],
  ]);
  for (const [i, [id, name, now, known]] of rows.entries()) {
    const y = 273 + 37 * i;
    const color = id === target ? b : id === 'intervals' ? a : ink;
    marks += pick('view', id, rect(4, y - 17, 472, 35, id === target ? 'var(--b-soft)' : 'transparent', 4)
      + text(11, y + 6, name, 'start', color, 16, 600)
      + text(290, y + 6, fmt(Math.sqrt(now)), 'end', ink, 17)
      + text(467, y + 6, fmt(Math.sqrt(known)), 'end', ink, 17));
  }
  return svg(370, 'Distributions centered at ' + fmt(m) + ' points. Population SD ' + fmt(Math.sqrt(variance))
    + '. ' + selected + ' SD ' + fmt(sd) + ', or ' + fmt(Math.sqrt(exact[target])) +
    ' with exact means at the observed schools.', marks);
}

/** @param {any} p @param {ReturnType<typeof models['school-fit']['run']>} r */
function checkSpread(p, r) {
  if (!r.check) {
    return svg(162, 'This check requires the original five schools.',
      text(240, 43, 'We only have scores for the original five schools.', 'middle', ink, 16)
      + pick('groups', 5, rect(80, 74, 320, 53, 'var(--a-soft)', 7)
        + text(240, 105, 'Return to five schools', 'middle', a, 18, 600)));
  }
  const { check } = r;
  const x = scaleLinear([28, 114], [20, 460]);
  const d = 1.959964 * Math.sqrt(r.prediction.school);
  /** @type {[string,number,number,number,string][]} */
  const entries = [
    ['Assume school SD ' + fmt(p.tau, 1), r.recovered.mean - d, r.recovered.mean, r.recovered.mean + d, a],
    ['Estimate the SD', check.lower, check.mean, check.upper, b],
  ];
  let marks = text(14, 21, 'Five observed means', 'start', ink, 17, 600)
    + text(465, 21, 'Sample SD  11.1', 'end', muted)
    + line(x(38), 66, x(104), 66, grid, 2);
  for (const v of models.sweep.run({ shift: 0, pupils: 10 }).scores) {
    marks += dot(x(v), 66, 5, ink) + text(x(v), 51, v, 'middle', muted, 14);
  }
  marks += text(14, 112, '95% intervals for a new school mean', 'start', ink, 17, 600);
  for (const v of [40, 60, 80, 100]) {
    marks += line(x(v), 160, x(v), 304, grid) + text(x(v), 324, v, 'middle', muted);
  }
  entries.forEach(([label, lo, mean, hi, color], i) => {
    const y = 195 + 89 * i;
    marks += text(14, y - 44, label, 'start', color, 16, 600)
      + line(x(lo), y, x(hi), y, color, 4) + dot(x(mean), y, 6, color)
      + text(x(lo) - 9, y + 5, fmt(+lo, 1), 'end', color, 16)
      + text(x(hi) + 9, y + 5, fmt(+hi, 1), 'start', color, 16);
  });
  for (const [i, tau] of [6, 10].entries()) {
    const left = 12 + i * 233;
    marks += pick('tau', tau, rect(left, 343, 221, 40, p.tau === tau ? 'var(--a-soft)' : 'var(--surface-2)', 5)
      + text(left + 110, 369, 'Try SD ' + tau, 'middle', a, 17, 600));
  }
  return svg(395, 'New-school mean, fixed SD interval ' + fmt(r.recovered.mean - d) + ' to '
    + fmt(r.recovered.mean + d) + '. Estimating the SD gives ' + fmt(check.lower) + ' to ' + fmt(check.upper) + '.', marks);
}

/** @param {any} p @param {ReturnType<typeof models['school-fit']['run']>} r */
export function schoolFitFigure(p, r) {
  if (p.view === 'check') return checkSpread(p, r);
  if (p.view === 'priors') {
    const sd = Math.sqrt(p.prior ** 2 + r.shift);
    const width = 3.25 * sd;
    return svg(322, 'Prior SD of the school average, ' + fmt(sd) + ' with the shift versus ' + fmt(p.prior) + ' without it.',
      line(15, 19, 54, 19, muted, 3, '6 4') + text(63, 24, 'Reused prior')
      + line(237, 19, 276, 19, a, 3) + text(286, 24, 'Induced prior')
      + normals(70 - width, 70 + width, 212, [
        { m: 70, sd: p.prior, color: muted, dashed: true }, { m: 70, sd, color: a, dashed: false },
      ], 480)
      + text(240, 260, 'Average of the school means', 'middle', muted)
      + pick('view', 'intervals', rect(95, 277, 290, 41, 'var(--a-soft)', 5)
        + text(240, 304, 'Compare posterior intervals', 'middle', a, 16, 600)));
  }
  if (p.view === 'school' || p.view === 'pupil') return forecast(p.view, r);
  if (r.samples.length) {
    const sd = Math.sqrt(r.direct.variance);
    const x = scaleLinear([-3.5, 3.5], [33, 458]), y = scaleLinear([0, 1], [239, 44]);
    let marks = line(x(-3.5), y(0), x(3.5), y(0), muted);
    for (const t of [0, 0.5, 1]) {
      marks += line(33, y(t), 458, y(t), grid) + text(25, y(t) + 5, fmt(t, 1), 'end', muted);
    }
    for (const z of [-3, -1.5, 0, 1.5, 3]) {
      marks += text(x(z), 263, fmt(r.direct.mean + sd * z), 'middle', muted);
    }
    for (const key of /** @type {const} */ (['pop', 'recovered'])) {
      const values = r.samples.map(s => s[key]).sort((u, v) => u - v);
      const pop = key === 'pop', color = pop ? a : b, left = pop ? 48 : 242;
      const median = values[values.length / 2];
      const dash = pop ? '' : '6 4';
      marks += pick('view', 'intervals', rect(left - 8, 2, 190, 34, 'transparent')
        + line(left, 19, left + 25, 19, color, 3, dash)
        + text(left + 34, 24, (pop ? 'POP' : 'Recovered') + '   ' + fmt(median), 'start', ink, 15, 600));
      const below = values.filter(v => v < r.direct.mean - 3.5 * sd).length;
      let d = 'M' + x(-3.5) + ' ' + y(below / values.length);
      values.forEach((v, i) => {
        const z = (v - r.direct.mean) / sd;
        if (Math.abs(z) <= 3.5) d += 'H' + x(z).toFixed(2) + 'V' + y((i + 1) / values.length).toFixed(2);
      });
      marks += path(d + 'H' + x(3.5), color, pop ? 3.5 : 2.5, 'none', dash);
    }
    return svg(317, 'Empirical cumulative distributions for direct and reconstructed population means. Both use 2,000 independent draws.',
      marks + text(240, 299, 'Population mean in points', 'middle', ink, 16, 550));
  }
  const rows = [
    { name: 'Direct POP', fit: r.direct, color: ink },
    { name: 'Recovered POP', fit: r.recovered, color: a },
    { name: 'Mean only', fit: r.plugIn, color: b },
    { name: 'Fitted schools', fit: r.fitted, color: c },
  ];
  const half = Math.max(4, ...rows.map(({ fit }) =>
    Math.ceil(Math.abs(fit.mean - 72) + 2 * Math.sqrt(fit.variance))));
  const x = scaleLinear([72 - half, 72 + half], [146, 412]);
  let marks = text(8, 22, 'Estimate', 'start', muted)
    + text(279, 22, 'Mean and 95% interval', 'middle', muted)
    + text(469, 22, 'SD', 'end', muted);
  for (const t of niceTicks(72 - half, 72 + half, 6)) {
    marks += line(x(t), 33, x(t), 208, grid) + text(x(t), 228, t, 'middle', muted);
  }
  for (const [i, { name, fit, color }] of rows.entries()) {
    const y = 52 + 46 * i, sd = Math.sqrt(fit.variance);
    const row = text(8, y + 5, name, 'start', ink, 15, 550)
      + line(x(fit.mean - 1.96 * sd), y, x(fit.mean + 1.96 * sd), y, color, 5)
      + dot(x(fit.mean), y, 7, 'var(--surface)') + dot(x(fit.mean), y, 5, color)
      + text(469, y + 5, fmt(sd), 'end');
    marks += i < 2 ? pick('view', 'draws', rect(4, y - 20, 470, 40, 'transparent') + row) : row;
  }
  const retained = r.plugIn.variance / r.recovered.variance;
  marks += line(8, 245, 472, 245, grid)
    + text(8, 271, 'Variance of the mean', 'start', ink, 15, 600)
    + text(470, 271, fmt(100 * (1 - retained), 1) + '% lost with mean only', 'end', ink, 15, 600)
    + rect(9, 284, 462 * retained, 13, a)
    + rect(9 + 462 * retained, 284, 462 * (1 - retained), 13, b)
    + text(9, 320, 'From fitted means', 'start', ink) + text(470, 320, 'From recovery', 'end', ink);
  return svg(333, 'Direct and recovered intervals coincide at a mean of ' + fmt(r.direct.mean)
    + '. The conditional mean alone has SD ' + fmt(Math.sqrt(r.plugIn.variance))
    + ' instead of ' + fmt(Math.sqrt(r.direct.variance)) + '.', marks);
}

/** @param {any} p @param {ReturnType<typeof models.together.run>} r */
export function togetherFigure(p, r) {
  const [h, k] = r.conditionalMean;
  const [xx, xy] = r.covariance[0], yy = r.covariance[1][1];
  // Leave room for the entire innovation range so a drag never rescales the axes.
  const extent = Math.max(2.8,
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
    + dragX('innovation', x(-2), x(2), x(u), y(v), 18)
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

// A pair of input marks on the same scale lets readers see the compensating
// contrasts or line up two group counts without reading off axis ticks.
/** @param {number} y @param {number} lo @param {number} hi
 * @param {{name:string, value:number, key?:string}[]} rows */
function inputPair(y, lo, hi, rows) {
  const x = scaleLinear([lo, hi], [145, 393]);
  let marks = line(8, y, 472, y, grid);
  rows.forEach(({ name, value, key }, i) => {
    const cy = y + 27 + i * 39;
    const color = i ? b : a;
    marks += text(9, cy + 5, name, 'start', ink, 14, 550)
      + line(x(lo), cy, x(hi), cy, 'var(--border)', 2)
      + line(x(0), cy - 8, x(0), cy + 8, muted)
      + line(x(0), cy, x(value), cy, color, 4)
      + dot(x(value), cy, 5, color)
      + text(470, cy + 5, lo === 0 ? String(value) : fmt(value), 'end', ink, 15, 600);
    if (key) marks += dragX(key, x(lo), x(hi), x(value), cy, 18);
  });
  return marks;
}

/** @param {any} p @param {ReturnType<typeof models.scales.run>} r */
export function scalesFigure(p, r) {
  return svg(339, 'Conditional shift density and the three by three Fisher matrix for group log standard deviations. Group contrasts sum to zero.',
    text(125, 24, 'Shift density', 'middle', ink, 16, 600)
    + normals(-2.5, 2.5, 194, [
      { m: r.conditionalMean, sd: r.conditionalSD, color: a, dashed: false },
    ], 252)
    + text(368, 24, 'Log-SD information', 'middle', ink, 16, 600)
    + matrixGrid(368, 45, r.fisher, 54)
    + text(368, 231, 'Groups 1, 2, 3', 'middle', muted)
    + inputPair(248, -2, 2, [
      { name: 'Groups 1 and 2', value: r.contrasts[0] },
      { name: 'Group 3', value: r.contrasts[2], key: 'contrast' },
    ]));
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
  return svg(330, 'Cross term and squared multiple correlation before and after sweeping, with group counts below.',
    marks + inputPair(240, 0, 20, [
      { name: 'Group 1 count', value: p.first, key: 'first' },
      { name: 'Group 2 count', value: p.second, key: 'second' },
    ]));
}

/** @param {any} p @param {ReturnType<typeof models.centering.run>} r */
export function centeringFigure(p, r) {
  const extent = Math.ceil(Math.max(...[...r.raw, ...r.scaled, ...r.contrasts].map(Math.abs)));
  const scale = scaleLinear([-extent, extent], [245, 48]);
  const cols = [74, 247, 420];
  const nextMode = p.mode === 'mixed' ? 'unit' : p.mode === 'unit' ? 'physical' : 'mixed';
  let scaledPoints = rect(cols[1] - 52, 5, 104, 248, 'transparent');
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
    values.forEach((v, j) => {
      const point = dot(cols[j], scale(v), 5, color);
      if (j === 1) scaledPoints += point;
      else marks += point;
    });
    marks += dot(24 + 155 * i, 280, 5, color)
      + text(38 + 155 * i, 285, 'Group ' + (i + 1) + '   ' + fmt(r.contrasts[i]), 'start', ink, 14, 600);
  });
  marks += pick('mode', nextMode, scaledPoints);
  return svg(302, 'Three group contrasts through the scaling and recentering steps. Dashed line marks zero.', marks);
}
