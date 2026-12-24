// Paper 2, Online Methods and Supplementary Notes 1 and 2.1–2.3.
// Variances and fitted coordinates are fixed inputs to the conditional examples.
import { mulberry32 } from '../../shared/rng.js';
import { pnorm, standardNormal } from '../lib/normal.js';
import { dot } from '../lib/linalg.js';

/** @param {number[]} values */
const sum = values => values.reduce((a, b) => a + b, 0);
const axes = ['1', '2', '3'];
const blocks = ['', '1', '2', '3', '12', '13', '23', '123'];

/** @param {{cell:string, change:number, pattern:string}} params */
function margins({ cell, change, pattern }) {
  const row = cell[0] === 'A' ? 0 : 1, column = Number(cell[1]) - 1;
  const cells = Array.from({ length: 2 }, (_, i) => [0, 1, 2].map(j => {
    if (pattern === 'single') return i === row && j === column ? change : 0;
    const sign = j === column ? 1 : j === (column + 1) % 3 ? -1 : 0;
    return (i === row ? change : -change) * sign;
  }));
  const rowMeans = cells.map(values => sum(values) / 3);
  const columnMeans = cells[0].map((v, j) => (v + cells[1][j]) / 2);
  const grand = sum(rowMeans) / 2;
  const rows = rowMeans.map(m => m - grand), columns = columnMeans.map(m => m - grand);
  const interaction = cells.map((values, i) => values.map((v, j) => v - grand - rows[i] - columns[j]));
  return { row, column, cells, grand, rowMeans, columnMeans, rows, columns, interaction };
}

/** @param {{block:string, interaction:number, q:number, draw:number}} params */
function allocate({ block, interaction, q, draw }) {
  const subset = block === 'mean' ? '' : block;
  const dimensions = axes.reduce((n, axis) => n * (subset.includes(axis) ? Number(axis) : 1), 1);
  const rng = mulberry32(draw);
  const sources = blocks.filter(t => [...subset].every(j => t.includes(j))).map(t => {
    const copies = axes.reduce((n, axis) => n * (t.includes(axis) ? 1 : Number(axis) + 1), 1);
    const variance = copies * (t === '123' ? interaction : 1);
    return { term: t || 'mean', copies, variance, prior: Math.sqrt(variance) * standardNormal(rng) };
  });
  const omega = sum(sources.map(t => t.variance));
  const discrepancy = q - sum(sources.map(t => t.prior));
  const contributions = sources.map(t => {
    const share = t.variance / omega;
    const value = t.prior + share * discrepancy;
    return { ...t, share, mean: q * share, value, sourceCoordinate: value / Math.sqrt(t.copies) };
  });
  const covariance = contributions.map(t => contributions.map(u =>
    (u === t ? t.variance : 0) - t.share * u.variance));
  return { dimensions, omega, discrepancy, contributions, covariance };
}

// Intercept bound for the complete 3^4 design. For a common non-intercept
// source variance v, all blocks of order j have variance 4^(4-j) v, j > 0.
/** @param {number} c @param {number} v */
export function condition(c, v) {
  const omega = 81 + 175 * v;
  const interceptVariance = 1 - 81 / (omega + 1 / c);
  return {
    popBound: (1 + 81 * c) * interceptVariance,
    s2zCondition: (c + 1 / v) / (c + 1 / omega),
    interceptVariance,
    logInterceptSdInfo: 2 * (81 / omega) ** 2,
  };
}

/** @param {{law:string, fitted:number, quantile:number, direction:number}} params */
function slicePrior({ law, fitted, quantile, direction }) {
  // d = 3, r = 1. The conditional direction lies on a circle.
  const remaining = 1 - fitted ** 2;
  const radius = law === 'gaussian' ? Math.sqrt(-2 * Math.log1p(-quantile))
    : Math.sqrt(remaining * (law === 'sphere' ? 1 : quantile));
  const density = law === 'gaussian' ? Math.exp(-0.5 * fitted ** 2) / Math.sqrt(2 * Math.PI)
    : law === 'sphere' ? 0.5 : 0.75 * remaining;
  const angle = direction * Math.PI / 180;
  return { density, radius, residual: [radius * Math.cos(angle), radius * Math.sin(angle)] };
}

/** @param {{angle:number, rotation:number, amplitude:number}} params */
function cubes({ angle, rotation, amplitude }) {
  const radians = angle * Math.PI / 180;
  const x = amplitude * Math.cos(radians), y = amplitude * Math.sin(radians);
  /** @param {number} t */
  const penalty = t => 3 * Math.log1p(Math.abs(t) / 2);
  const both = amplitude / Math.SQRT2;
  const rotated = radians - rotation * Math.PI / 180;
  const length = Math.sqrt(8) * amplitude;
  // Relative to the same balanced pattern, in the chosen basis.
  /** @param {number} theta */
  const coefficientPenalty = theta => penalty(length * Math.cos(theta)) + penalty(length * Math.sin(theta));
  return {
    x, y, length,
    densityRatio: Math.exp(8 * (2 * penalty(both) - penalty(x) - penalty(y))),
    coefficientRatio: Math.exp(coefficientPenalty(Math.PI / 4 - rotation * Math.PI / 180) - coefficientPenalty(rotated)),
  };
}

/** @param {{scale:number, h:number, shift:number, contrast:number}} params */
function complete({ scale, h, shift, contrast }) {
  // Four orthonormal columns of a 2 × 2 factorial design, first index fastest.
  const row = [0.5, -0.5, 0.5, -0.5], column = [0.5, 0.5, -0.5, -0.5];
  const highest = [0.5, -0.5, -0.5, 0.5];
  const lower = [0.5, -1], auxiliary = [h, 0.4];
  const populationLower = lower.map((a, i) => a - scale * auxiliary[i]);
  /** @param {number[]} pair */
  const expand = pair => row.map((r, i) => pair[0] * r + pair[1] * column[i]);
  const gamma = highest.map(u => u * contrast);
  const cells = expand(auxiliary).map((t, i) => gamma[i] + scale * (t + shift / 2));
  const logits = expand(lower).map((t, i) => t + gamma[i]);
  const populationLogits = expand(populationLower).map((t, i) => t + cells[i]);
  const weights = logits.map(Math.exp);
  return {
    lower, populationLower, gamma, cells, logits, populationLogits,
    probabilities: weights.map(w => w / sum(weights)), cellVariance: 0.75 * scale ** 2,
    recovered: { contrast: dot(cells, highest), h: dot(cells, row) / scale, shift: sum(cells) / (2 * scale) },
  };
}

// One cell with logit -t and count y out of ten. Other logits have logsumexp 0.
// For the second moment, db = t d(log t) supplies the third power of t.
/** @param {number} t @param {number} count @param {number} scale */
export function tailWeight(t, count, scale) {
  const logKernel = -count * t - 10 * Math.log1p(Math.exp(-t)) - 3 * Math.log1p(t / (2 * scale));
  return Math.exp(3 * Math.log(t) + logKernel);
}

/** @param {{tau:number, n:number, pilot:number}} params */
function scaling({ tau, n, pilot }) {
  const sizes = [n, 12, 12];
  const helmert = [[1, -1, 0].map(x => x / Math.SQRT2), [1, 1, -2].map(x => x / Math.sqrt(6))];
  const information = helmert.map(q => sum(q.map((value, i) => sizes[i] * value ** 2)));
  const multipliers = information.map(info => tau / Math.sqrt(1 + tau ** 2 * info));
  const weights = sizes.map(size => 1 / (1 + size * pilot ** 2));
  const d = weights.map(w => tau * (1 - w) + w);
  const groupMatrix = helmert.map(q => helmert.map(r => tau * sum(q.map((x, i) => x * r[i] / d[i]))));
  return {
    information, multipliers, weights, groupMatrix, groupJacobian: tau ** 2 * sum(d) / (3 * d[0] * d[1] * d[2]),
    contrastJacobian: multipliers[0] * multipliers[1], rawSd: multipliers.map(m => tau / m),
  };
}

export const models = {
  margins: {
    controls: {
      cell: { label: 'Selected cell', options: { A1: 'A1', A2: 'A2', A3: 'A3', B1: 'B1', B2: 'B2', B3: 'B3' }, value: 'A1' },
      change: { label: 'Change in score', min: -12, max: 12, step: 1, value: 6 },
      pattern: { label: 'Where to change scores', options: { single: 'One cell', balanced: 'Four corners' }, value: 'single' },
    },
    run: margins,
  },
  'row-split': {
    controls: {
      columns: { label: 'Observed settings', min: 1, max: 30, step: 1, value: 5 },
      rowVariance: { label: 'Row variance', min: 0.1, max: 2, step: 0.1, value: 0.4 },
      cellVariance: { label: 'Interaction variance', min: 0.1, max: 3, step: 0.1, value: 1.8 },
      z: { label: 'Row effect in conditional SDs from its mean', min: -2.5, max: 2.5, step: 0.1, value: 0.8 },
    },
    /** @param {{columns:number, rowVariance:number, cellVariance:number, z:number}} params */
    run({ columns, rowVariance, cellVariance, z }) {
      const d = 1.3;
      const fraction = rowVariance / (rowVariance + cellVariance / columns);
      const mean = fraction * d, variance = fraction * cellVariance / columns;
      const row = mean + Math.sqrt(variance) * z;
      const predictiveVariance = variance + cellVariance;
      return { d, fraction, mean, variance, row, interaction: d - row, predictiveVariance,
        probabilityPositive: pnorm(mean / Math.sqrt(predictiveVariance)) };
    },
  },
  tensor: {
    controls: {
      block: { label: 'Grid block', options: { mean: 'Constant', ...Object.fromEntries(blocks.slice(1).map(t => [t, 'Axes ' + t])) }, value: '1' },
      interaction: { label: 'Three-way variance', min: 0.25, max: 8, step: 0.25, value: 1, hint: 'Every other source has variance 1.' },
      q: { label: 'Fitted grid coordinate', min: -5, max: 5, step: 0.1, value: 2 },
      draw: { label: 'Prior draw number', min: 1, max: 100, step: 1, value: 9 },
    },
    run: allocate,
  },
  'softmax-shift': {
    controls: {
      contrast: { label: 'Unit contrast', min: -2, max: 2, step: 0.1, value: 1.1 },
      shift: { label: 'Common shift per logit', min: -2, max: 2, step: 0.1, value: -0.4 },
      first: { label: 'First prior variance', min: 0.1, max: 4, step: 0.1, value: 3 },
      second: { label: 'Second prior variance', min: 0.1, max: 4, step: 0.1, value: 1 },
    },
    /** @param {{contrast:number, shift:number, first:number, second:number}} params */
    run({ contrast, shift, first, second }) {
      const variance = (first + second) / 2, covariance = (first - second) / 2;
      const logits = [shift + contrast / Math.SQRT2, shift - contrast / Math.SQRT2];
      const conditionalVariance = variance - covariance ** 2 / variance;
      return { logits, probability: 1 / (1 + Math.exp(logits[1] - logits[0])), variance, covariance,
        conditionalMean: contrast * covariance / variance, conditionalVariance };
    },
  },
  conditioning: {
    controls: {
      replicates: { label: 'Observations per cell', min: 1, max: 500, step: 1, value: 192 },
      variance: { label: 'Variance of each non-intercept term', min: 0.05, max: 1, step: 0.05, value: 0.25 },
    },
    /** @param {{replicates:number, variance:number}} params */
    run: ({ replicates, variance }) => condition(replicates, variance),
  },
  elliptical: {
    controls: {
      law: { label: 'Spherical law', options: { ball: 'Uniform ball', sphere: 'Unit sphere', gaussian: 'Standard Normal' }, value: 'ball' },
      fitted: { label: 'First coordinate', min: -0.99, max: 0.99, step: 0.01, value: 0.65 },
      direction: { label: 'Residual angle in degrees', min: 0, max: 360, step: 1, value: 35 },
    },
    /** @param {{law:string, fitted:number, direction:number}} p */
    run(p) {
      const result = slicePrior({ ...p, quantile: 0.5 });
      return { ...result, radius90: slicePrior({ ...p, quantile: 0.9 }).radius };
    },
  },
  'sparse-cells': {
    controls: {
      angle: { label: 'Allocation angle in degrees', min: 0, max: 90, step: 1, value: 0 },
      amplitude: { label: 'Combined amplitude in kernel scales', min: 0.25, max: 1.5, step: 0.05, value: 1 },
      rotation: { label: 'Rotation of the coordinate basis in degrees', min: 0, max: 90, step: 1, value: 0 },
    },
    run: cubes,
  },
  completion: {
    controls: {
      contrast: { label: 'Interaction coordinate', min: -2, max: 2, step: 0.1, value: 1.4 },
      h: { label: 'Auxiliary row coordinate', min: -2, max: 2, step: 0.1, value: 1.3 },
      shift: { label: 'Auxiliary constant', min: -2, max: 2, step: 0.1, value: -0.6 },
      scale: { label: 'Kernel scale', min: 0.1, max: 2, step: 0.1, value: 0.9 },
    },
    run: complete,
  },
  'independent-cells': {
    controls: {
      count: { label: 'Count in the cell out of 10', min: 0, max: 3, step: 1, value: 0 },
      scale: { label: 'GDP scale', min: 0.5, max: 3, step: 0.1, value: 1 },
      distance: { label: 'Distance into the negative tail', min: 1, max: 100, step: 1, value: 16 },
    },
    /** @param {{count:number, scale:number, distance:number}} params */
    run({ count, scale, distance }) {
      const x = -distance / scale;
      const logistic = -Math.log(2 * (1 + Math.abs(x) / 2) ** 2 - 1);
      return { logistic, weight: tailWeight(distance, count, scale), limit: count ? 0 : (2 * scale) ** 3,
        scaleRate: 2 + Math.abs(x) };
    },
  },
  'partial-scaling': {
    controls: {
      tau: { label: 'Current group SD', min: 0.1, max: 2, step: 0.05, value: 0.4 },
      n: { label: 'Size of group one', min: 1, max: 48, step: 1, value: 1, hint: 'Groups two and three each have 12 observations.' },
      pilot: { label: 'Pilot group SD for fixed weights', min: 0.1, max: 1, step: 0.05, value: 0.6 },
    },
    run: scaling,
  },
};
