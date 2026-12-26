import { dot, dragX, fmt, line, path, pick, rect, svg, text } from './figure.js';
import { linePath, scaleLinear } from '../lib/plot.js';

/** @import { models } from './computing.js' */

const blue = 'var(--a)', orange = 'var(--b)', muted = 'var(--muted)', ink = 'var(--ink)';
/** @param {number} x @param {number} y @param {string} str */
const heading = (x, y, str, anchor = 'start') => text(x, y, str, anchor, ink, 15, 650);

/** @param {Parameters<typeof models['check-draw']['run']>[0]} p @param {ReturnType<typeof models['check-draw']['run']>} r */
export function cloud(p, r) {
  const extent = Math.max(2, Math.ceil(Math.max(...r.points.flat().map(t => Math.abs(t - 0.5)))));
  const x = scaleLinear([0.5 - extent, 0.5 + extent], [50, 310]);
  const y = (/** @type {number} */ v) => 320 - x(v);
  let marks = '';
  for (let k = 1 - extent; k <= extent; k++) {
    marks += line(x(k), 10, x(k), 270) + line(50, y(k), 310, y(k)) +
      text(x(k), 290, fmt(k, 0), 'middle', muted) + text(38, y(k) + 5, fmt(k, 0), 'end', muted);
  }
  marks += line(50, 10, 310, 270, orange, 2, '6 4');
  for (const [a, b] of r.points) marks += dot(x(a), y(b), 3, 'var(--a-strong)');
  const plot = pick('mode', p.mode === 'joint' ? 'separate' : 'joint', rect(50, 10, 260, 260, 'transparent') + marks);
  return svg(320, 'Reconstructed A and B. ' + (p.mode === 'joint' ? 'Every pair sums to one.' : 'Independent draws stray off the line.'), plot +
    heading(180, 314, 'Contribution A', 'middle') + heading(10, 145, 'B', 'middle') +
    line(333, 62, 361, 62, orange, 2, '6 4') + text(369, 67, 'A + B = 1') +
    dot(347, 91, 4, blue) + text(369, 96, 'One draw') +
    text(334, 148, 'Covariance', 'start', muted) + heading(334, 171, fmt(r.covariance, 3)) +
    text(334, 211, 'SD of the sum', 'start', muted) + heading(334, 234, fmt(r.sumSD, 3)));
}

/** @param {Parameters<typeof models['ranks']['run']>[0]} p @param {ReturnType<typeof models['ranks']['run']>} r */
export function histogram(p, r) {
  const limit = Math.ceil(Math.max(...r.counts) / 10) * 10;
  const y = scaleLinear([0, limit], [232, 36]);
  const x = (/** @type {number} */ i) => 42 + i * 20;
  let marks = heading(32, 18, 'Frequency') + text(469, 18, '200 simulations', 'end', muted);
  for (const n of [0, limit / 2, limit]) marks += line(30, y(n), 454, y(n)) + text(25, y(n) + 5, n, 'end', muted);
  r.counts.forEach((n, i) => {
    marks += rect(x(i) - 8, y(n), 16, 232 - y(n), blue, 1);
    if (!(i % 5)) marks += text(x(i), 253, i, 'middle', muted);
  });
  marks += line(30, y(200 / 21), 454, y(200 / 21), ink, 2, '5 3') +
    heading(242, 280, p.statistic === 'effect' ? 'Rank of generating effect' : 'Rank of log likelihood at truth', 'middle') +
    line(115, 303, 143, 303, ink, 2, '5 3') + text(153, 308, 'Expected count if uniform');
  return svg(318, 'Histogram of ranks 0 to 20, counts ' + r.counts.join(', '),
    pick('statistic', p.statistic === 'effect' ? 'likelihood' : 'effect', rect(30, 36, 424, 251, 'transparent') + marks));
}

/** @param {Parameters<typeof models['agreement']['run']>[0]} p @param {ReturnType<typeof models['agreement']['run']>} r */
export function intervals(p, r) {
  // Keep the scale fixed as the difference moves, including the interval at either endpoint.
  const end = Math.max(0.3, 0.25 + 2 * r.se);
  const x = scaleLinear([-end, end], [35, 445]);
  let marks = rect(x(-0.15), 32, x(0.15) - x(-0.15), 174, 'var(--a-soft)', 4) +
    heading(240, 19, 'Precision tolerance', 'middle') + line(x(0), 32, x(0), 206, muted, 1.5, '4 4');
  for (const tick of [-0.15, 0, 0.15]) marks += text(x(tick), 225, fmt(tick), 'middle', muted);
  for (const [i, se] of [p.direct, p.recovered, r.se].entries()) {
    const y = i * 56 + 73;
    const color = i < 2 ? muted : orange;
    const center = i < 2 ? 0 : p.gap;
    const lo = x(center - 1.96 * se), hi = x(center + 1.96 * se);
    marks += text(9, y - 16, ['POP error', 'S2Z error', 'Difference'][i]) +
      line(lo, y, hi, y, color, 3) + line(lo, y - 6, lo, y + 6, color, 2) + line(hi, y - 6, hi, y + 6, color, 2) +
      dot(x(center), y, 5, color);
  }
  return svg(269, '95% Monte Carlo interval for difference ' + fmt(r.low, 3) + ' to ' + fmt(r.high, 3),
    marks + dragX('gap', x(-0.25), x(0.25), x(p.gap), 185, 19) + heading(240, 254, 'Pooled posterior SDs', 'middle'));
}

/** @param {Parameters<typeof models['retries']['run']>[0]} p @param {ReturnType<typeof models['retries']['run']>} r */
export function attempts(p, r) {
  const x = scaleLinear([0, 24], [143, 453]);
  const failed = 'color-mix(in srgb, var(--b) 38%, var(--surface))';
  const passed = 'color-mix(in srgb, var(--a) 30%, var(--surface))';
  const chosen = 'color-mix(in srgb, var(--a) 85%, black)';
  let marks = heading(143, 20, 'Cumulative chain-seconds');
  for (const tick of [0, 6, 12, 18, 24]) {
    marks += line(x(tick), 52, x(tick), 235) + text(x(tick), 42, tick, 'middle', muted);
  }
  r.choices.forEach((job, i) => {
    const y = 71 + i * 47;
    const selected = r.winners.some(w => w.choice === job.choice && w.method === job.method);
    marks += text(4, y + 5, job.method + ' ' + job.choice, 'start', ink, 14, selected ? 700 : 400);
    let start = 0;
    job.attempts.forEach((t, j) => {
      const success = j === job.attempts.length - 1;
      const fill = !success ? failed : selected ? chosen : passed;
      const charge = p.clock === 'all' || (selected && (success || p.clock === 'cumulative'));
      if (charge) marks += line(x(start), y + 18, x(start + t) - 2, y + 18, ink, 3);
      const bar = rect(x(start), y - 14, x(t) - x(0) - 2, 28, fill, 3) +
        text(x(start + t / 2) - 1, y + 5, success ? t : '× ' + t, 'middle', selected && success ? 'white' : ink, 14, 600);
      marks += pick('clock', selected ? (success ? 'last' : 'cumulative') : 'all', bar);
      start += t;
    });
  });
  return svg(283, 'Time to a passing fit. Selected ' + r.winners.map(j => j.method + ' ' + j.choice).join(' and '),
    marks + rect(9, 253, 19, 18, failed, 2) + text(18.5, 267, '×', 'middle', ink, 16, 650) + text(35, 267, 'Failed') +
    rect(108, 253, 17, 18, passed, 2) + text(133, 267, 'Passed') +
    rect(211, 253, 17, 18, chosen, 2) + text(236, 267, 'Chosen pass') +
    line(357, 262, 379, 262, ink, 3) + text(387, 267, 'Charged'));
}

/** @param {Parameters<typeof models['benchmarks']['run']>[0]} p @param {ReturnType<typeof models['benchmarks']['run']>} r */
export function rates(p, r) {
  const x = (/** @type {number} */ v) => 196 + 29 * Math.log2(v);
  const bottom = r.rows.length * 62 + 66;
  let marks = heading(3, 20, 'Comparison') + heading(472, 20, 'S2Z / POP', 'end');
  for (const tick of [0.5, 1, 2, 4, 8, 16, 32, 64]) {
    marks += line(x(tick), 32, x(tick), bottom - 22, tick === 1 ? muted : 'var(--grid)', tick === 1 ? 1.5 : 1) +
      text(x(tick), bottom, tick === 0.5 ? '½' : tick, 'middle', muted);
  }
  r.rows.forEach(({ label, ratio, both, total, ratePairs }, i) => {
    const y = 52 + 62 * i;
    const color = ratio !== null && ratio > 1 ? blue : orange;
    const summary = ratePairs === both ? both.toLocaleString('en-US') + ' / ' + total.toLocaleString('en-US') + ' pairs' : ratePairs.toLocaleString('en-US') + ' timed pairs';
    const estimate = ratio === null
      ? rect(216, y - 14, 257, 36, 'var(--surface-2)', 4) + heading(344, y + 9, 'No paired rate', 'middle')
      : line(x(1), y + 4, x(ratio), y + 4, color, 4) + dot(x(ratio), y + 4, 6, color) +
        heading(472, y + 10, fmt(ratio), 'end');
    marks += pick('unit', p.unit === 'time' ? 'work' : 'time', rect(0, y - 20, 480, 50, 'transparent') +
      text(3, y, label) + text(3, y + 19, summary, 'start', muted) + estimate);
  });
  const unit = p.unit === 'time' ? 'chain-second' : 'leapfrog';
  return svg(bottom + 42, 'Geometric mean S2Z to POP ratios of minimum bulk ESS per ' + unit + '. ' +
    r.rows.map(row => row.label + ', ' + (row.ratio ?? 'no paired rate') + ', ' + row.ratePairs +
      ' pairs used out of ' + row.total).join('. '), marks +
    text(18, bottom + 32, '← POP leads') + text(x(1), bottom + 32, 'Equal at 1', 'middle', muted) +
    text(463, bottom + 32, 'S2Z leads →', 'end'));
}

/** @param {Parameters<typeof models['refresh']['run']>[0]} p @param {ReturnType<typeof models['refresh']['run']>} r */
export function traces(p, r) {
  const limit = Math.ceil(Math.max(...r.trace.flatMap(row => [Math.abs(row.draw), Math.abs(row.mean)])));
  const x = (/** @type {number} */ i) => 42 + 5.25 * i;
  let marks = '';
  for (const [i, field] of (/** @type {const} */ (['mean', 'draw'])).entries()) {
    const mid = 90 + i * 142;
    const y = (/** @type {number} */ v) => mid - v * 53 / limit;
    const color = i ? blue : orange;
    marks += heading(42, mid - 70, i ? 'Fresh conditional draws' : 'Conditional means');
    for (const t of [-limit, 0, limit]) marks += line(42, y(t), x(79), y(t)) + text(31, y(t) + 4, fmt(t, 0), 'end', muted);
    marks += path(linePath(r.trace.map((row, j) => [x(j), y(row[field])])), color, 2);
  }
  const split = x(79 * p.share);
  marks += text(42, 310, '1') + heading(240, 310, 'Iteration', 'middle') + text(x(79), 310, 80, 'end')
    + heading(42, 352, 'Mean variance  ' + fmt(100 * p.share, 0) + '%')
    + heading(x(79), 352, 'Fresh noise  ' + fmt(100 * (1 - p.share), 0) + '%', 'end')
    + rect(x(0), 367, split - x(0), 12, orange) + rect(split, 367, x(79) - split, 12, blue)
    + dot(split, 373, 6, ink) + dragX('share', x(0), x(79), split, 373, 19);
  return svg(397, '80 iterations of conditional means and draws. Expected lag-one correlation after refresh ' + fmt(r.lagOne), marks);
}

/** @param {Parameters<typeof models['metric']['run']>[0]} p @param {ReturnType<typeof models['metric']['run']>} r */
export function modes(p, r) {
  let marks = '';
  for (const [i, value] of [r.sum, r.difference].entries()) {
    const mid = 98 + i * 143;
    const omega = Math.sqrt(value);
    marks += heading(14, mid - 66, i ? 'Difference direction' : 'Sum direction') +
      text(465, mid - 66, 'Frequency ' + fmt(omega, 3), 'end', muted) +
      line(14, mid, 466, mid) + line(14, mid - 49, 14, mid + 49);
    const trajectory = (/** @type {number} */ w) => linePath(Array.from({ length: 241 }, (_, j) =>
      [14 + 452 * j / 240, mid - 46 * Math.cos(4 * Math.PI * j * w / 240)]));
    marks += path(trajectory(1), muted, 1.5, 'none', '4 4') + path(trajectory(omega), i ? orange : blue, 2.6);
  }
  return svg(346, 'Unit amplitude trajectories along the two modes. Frequency ratio ' + fmt(r.frequencyRatio),
    marks + pick('fraction', p.fraction === 1 ? 0 : 1, rect(22, 302, 170, 40, 'transparent')
      + line(36, 322, 67, 322, muted, 1.5, '4 4') + text(76, 327, 'Exact metric')) +
    text(462, 327, 'Time from 0 to 4π', 'end', muted));
}

/** @param {Parameters<typeof models['integrate']['run']>[0]} p @param {ReturnType<typeof models['integrate']['run']>} r */
export function rotations(p, r) {
  const limit = Math.max(...[r.cells, r.rotated].flatMap(m => [m[0][0], m[1][1]]));
  let marks = '';
  for (const [i, matrix] of [r.cells, r.rotated].entries()) {
    const center = 122 + i * 235;
    const color = i ? blue : orange;
    const a = Math.sqrt(matrix[0][0]), b = matrix[1][0] / a, c = Math.sqrt(matrix[1][1] - b * b);
    marks += heading(center, 24, i ? 'Sum and difference' : 'Two cell means', 'middle') +
      line(center, 40, center, 240, muted) + line(center - 100, 140, center + 100, 140, muted);
    const ellipse = linePath(Array.from({ length: 121 }, (_, j) => {
      const t = j * Math.PI / 60;
      return [center + 92 * a * Math.cos(t) / Math.sqrt(limit),
        140 - 92 * (b * Math.cos(t) + c * Math.sin(t)) / Math.sqrt(limit)];
    }));
    marks += path(ellipse + 'Z', color, 2, i ? 'var(--a-soft)' : 'var(--b-soft)') +
      dot(center, 140, 3, color) + text(center, 269, 'Covariance ' + fmt(matrix[0][1], 3), 'middle');
  }
  for (const [i, key] of ['n', 'm'].entries()) {
    const value = i ? p.m : p.n, y = 333 + 36 * i, x = 146 + 300 * (value - 1) / 39;
    marks += text(10, y + 5, 'Cell ' + (i + 1) + ' · n = ' + value) + line(146, y, 446, y, 'var(--grid)', 4)
      + line(146, y, x, y, blue, 3) + dot(x, y, 5, blue) + dragX(key, 146, 446, x, y, 17);
  }
  return svg(390, 'One-SD ellipses before and after rotation. Rotated covariance ' + fmt(r.rotated[0][1], 3),
    marks + text(240, 302, 'One SD along each principal axis, same scale', 'middle', muted));
}
