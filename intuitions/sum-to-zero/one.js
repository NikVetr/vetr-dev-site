// Deterministic examples. Innovation controls stand in for individual draws.
import { addScaled, dot, matVec, solve } from '../lib/linalg.js';
import { mulberry32 } from '../../shared/rng.js';
import { standardNormal } from '../lib/normal.js';

/** @param {number[]} values */
const sum = values => values.reduce((a, b) => a + b, 0);
/** @param {number[]} values */
const mean = values => sum(values) / values.length;
/** @param {number[]} values */
const center = values => {
  const m = mean(values);
  return values.map(x => x - m);
};

/** @param {{shift: number, pupils: number}} params */
function sweep({ shift, pupils }) {
  const scores = [58, 67, 73, 81, 86];
  const counts = [10, 10, 10, 10, pupils];
  const theta = mean(scores);
  const alpha = theta - shift;
  return {
    counts, scores, theta, alpha,
    effects: scores.map(x => x - alpha),
    contrasts: center(scores),
    pupilMean: dot(scores, counts) / sum(counts),
  };
}

// Materialize the small teaching matrices so each entry can be inspected.
/** @param {number} n @param {string} basis */
function embedding(n, basis) {
  return Array.from({ length: n }, (_, i) =>
    Array.from({ length: n - 1 }, (_, k) => {
      if (basis === 'negative') return i === n - 1 ? -1 : Number(i === k);
      if (basis === 'reflection') {
        return i === n - 1 ? -1 / Math.sqrt(n) : Number(i === k) - 1 / (n + Math.sqrt(n));
      }
      const j = k + 1;
      return (i < j ? 1 : i === j ? -j : 0) / Math.sqrt(j * (j + 1));
    }));
}

/** @param {{groups: number, basis: string, shape: string, law: string}} params */
function contrasts({ groups, basis, shape, law }) {
  const Q = embedding(groups, basis);
  const variance = law === 'student' ? 2 : 1; // t₄ with identity scatter
  if (shape === 'vector') {
    const covariance = Q.map(a => Q.map(b => variance * dot(a, b)));
    return { Q, covariance, dimension: groups - 1 };
  }
  const R = embedding(3, basis);
  const X = Q[0].map((_, k) => [1 / (k + 1), (k - 1) / 2]);
  const XR = X.map(row => matVec(R, row));
  const interaction = Q.map(row => R.map((_, j) => dot(row, XR.map(x => x[j]))));
  // One column of the full covariance, indexed by the bottom right cell.
  const covariance = Q.map(a => R.map(b => variance * dot(a, Q[groups - 1]) * dot(b, R[2])));
  return { Q, R, X, interaction, covariance, dimension: (groups - 1) * 2 };
}

/** @param {{groups: number, prior: number, theta: number, z: number}} params */
function recover({ groups, prior, theta, z }) {
  const tau = 2;
  const v = tau ** 2 / groups;
  const W = prior ** 2 + v;
  const weight = v / W;
  const conditionalMean = weight * theta;
  const conditionalSD = prior * Math.sqrt(weight);
  const shift = conditionalMean + conditionalSD * z;
  return {
    tau, shiftVariance: v, grandVariance: W, weight, conditionalMean, conditionalSD,
    shift, alpha: theta - shift, newMean: theta - conditionalMean,
    newGroupVariance: conditionalSD ** 2 + tau ** 2,
  };
}

// Unit-mass leapfrog in two posterior coordinates, starting at the mode.
// The modal coordinates are subtracted so the gradient is just P times q.
/** @param {number} a @param {number} cross @param {number} b @param {number} steps */
function trajectory(a, cross, b, steps) {
  const gap = Math.hypot(a - b, 2 * cross);
  const fast = (a + b + gap) / 2, slow = (a + b - gap) / 2;
  const angle = Math.atan2(2 * cross, a - b) / 2;
  const h = 0.75 / Math.sqrt(fast);
  let x = 0, y = 0, px = 1.5, py = -0.45;
  const points = [[x, y]];
  for (let i = 0; i < steps; i++) {
    px -= h / 2 * (a * x + cross * y);
    py -= h / 2 * (cross * x + b * y);
    x += h * px;
    y += h * py;
    px -= h / 2 * (a * x + cross * y);
    py -= h / 2 * (cross * x + b * y);
    points.push([x, y]);
  }
  return { precision: [[a, cross], [cross, b]], fast, slow, angle, h, points,
    frequencyRatio: Math.sqrt(fast / slow) };
}

/** @param {{pupils:number, steps:number}} params */
function ridge({ pupils, steps }) {
  const fit = schoolFit({ pupils, groups: 5, prior: 4, tau: 6 });
  const c = 1 / fit.error;
  // The second S2Z axis is a unit school contrast divided by sqrt(J).
  // It then has the same measurement variance as the ordinary mean.
  return {
    pop: trajectory(1 / 16 + c, c, 1 / fit.shift + c, steps),
    s2z: trajectory(1 / (16 + fit.shift) + c, 0, 1 / fit.shift + c, steps),
    ridgeOffset: fit.observed - fit.fitted.mean,
  };
}

// A balanced normal fit. Contrasts are independent of the sample grand mean
// given these scales. Compute both routes separately so we can check equality.
/** @param {{groups:number, pupils:number, prior:number, tau:number, view?:string}} params */
function schoolFit({ groups, pupils, prior, tau, view }) {
  const observed = 73, baseline = 70;
  const error = 12 ** 2 / (groups * pupils);
  const shift = tau ** 2 / groups;
  const priorVariance = prior ** 2;
  /** @param {number} variance @param {number} noise */
  function update(variance, noise) {
    const weight = variance / (variance + noise);
    return { mean: baseline + weight * (observed - baseline), variance: weight * noise };
  }
  const direct = update(priorVariance, error + shift);
  const fitted = update(priorVariance + shift, error);
  const fraction = priorVariance / (priorVariance + shift);
  const conditional = fraction * shift;
  const plugIn = {
    mean: baseline + fraction * (fitted.mean - baseline),
    variance: fraction ** 2 * fitted.variance,
  };
  const recovered = { mean: plugIn.mean, variance: plugIn.variance + conditional };
  const result = { observed, baseline, error, shift, direct, fitted, plugIn, conditional, recovered };
  if (view !== 'draws') return { ...result, samples: [] };
  const rng = mulberry32(421);
  const samples = Array.from({ length: 2000 }, () => {
    const pop = direct.mean + Math.sqrt(direct.variance) * standardNormal(rng);
    const theta = fitted.mean + Math.sqrt(fitted.variance) * standardNormal(rng);
    const m = (1 - fraction) * (theta - baseline) + Math.sqrt(conditional) * standardNormal(rng);
    return { pop, theta, shift: m, recovered: theta - m };
  });
  return { ...result, samples };
}

// One varying intercept A and a correlated (intercept, slope) pair B.
// H maps both factors to the centered population intercept and slope.
/** @param {{xbar: number, rho: number, innovation: number, theta: number}} params */
function together({ xbar, rho, innovation, theta }) {
  const H = [[1, 1, xbar], [0, 0, 1]];
  const S = [[1, 0, 0], [0, 1, rho], [0, rho, 1]];
  const SHt = S.map(row => matVec(H, row));
  const W = H.map((row, i) => addScaled(matVec(H, matVec(S, row)), [[1, 0], [0, 1]][i]));
  const target = [theta, 0.5];
  const priorMeans = [innovation, -0.7, -0.7 * rho + 0.6 * Math.sqrt(1 - rho ** 2)];
  const priorBeta = [0.4, -0.3];
  const priorTotal = addScaled(priorBeta, matVec(H, priorMeans));
  /** @param {number[]} rhs */
  function solveW(rhs) {
    const solution = solve(W, rhs);
    if (!solution) throw new Error('Singular grand mean covariance');
    return solution;
  }
  const delta = solveW(addScaled(target, priorTotal, -1));
  const regression = SHt.map(solveW);
  const beta = addScaled(priorBeta, delta);
  const means = addScaled(priorMeans, matVec(SHt, delta));
  const conditionalMean = matVec(regression, target);
  const covariance = S.map((row, i) => addScaled(row, matVec(SHt, regression[i]), -1));
  return { H, S, W, target, priorTotal, priorBeta, priorMeans, beta, means, conditionalMean, covariance };
}

/** @param {{precision: number, contrast: number, prior: number}} params */
function scales({ precision, contrast, prior }) {
  const contrasts = [-contrast / 2, -contrast / 2, contrast];
  const q = [1, 1, precision];
  const q0 = 1 / prior ** 2;
  const theta = 1;
  const P = q0 + sum(q);
  const conditionalMean = (q0 * theta - dot(q, contrasts)) / P;
  const conditionalSD = 1 / Math.sqrt(P);
  const pi = q.map(x => x / P);
  const fisher = pi.map((x, i) => pi.map((y, j) => (i === j ? 2 - 4 * x : 0) + 2 * x * y));
  return {
    theta, contrasts, q, P, conditionalMean, conditionalSD, fisher,
    commonInformation: sum(fisher.flat()),
    probability: 1 / (1 + Math.exp(-theta - contrast)),
  };
}

/** @param {{first: number, second: number, prior: number, tau: number}} params */
function information({ first, second, prior, tau }) {
  const total = first + second;
  const q = 1 / tau ** 2;
  const conventional = first ** 2 / (first + q) + second ** 2 / (second + q);
  const cross = (first - second) / Math.SQRT2;
  const swept = cross ** 2 / (total / 2 + q);
  const A = total + 1 / prior ** 2;
  const inducedA = total + 1 / (prior ** 2 + tau ** 2 / 2);
  return {
    conventional, swept, cross, gap: conventional - swept, A, inducedA,
    conventionalR2: conventional / A, sweptR2: swept / inducedA,
  };
}

/** @param {{tau: number, weak: number, strong: number, mode: string}} params */
function centering({ tau, weak, strong, mode }) {
  const weights = [weak, 1, strong];
  const fractions = weights.map(w => mode === 'physical' ? 0 : mode === 'unit' ? 1 : 1 / (1 + w));
  const raw = [-1.6, 0.2, 1.4];
  const d = fractions.map(f => tau * (1 - f) + f);
  const scaled = raw.map((u, i) => tau * u / d[i]);
  const contrasts = center(scaled);
  const logScale = Math.log(mean(d)) - sum(d.map(x => Math.log(x)));
  const logJacobian = (raw.length - 1) * Math.log(tau) + logScale;
  const logPrior = logScale - dot(contrasts, contrasts) / (2 * tau ** 2);
  // Curvature along the unit contrast between the outer groups.
  const curvature = (weak + strong) / 2;
  return {
    weights, fractions, raw, d, scaled, contrasts, logScale, logJacobian, logPrior,
    physicalPrecision: curvature + 1 / tau ** 2, unitPrecision: 1 + tau ** 2 * curvature,
  };
}

const prior = { label: 'Population prior SD', min: 0.1, max: 4, step: 0.1, value: 1 };

export const models = {
  sweep: {
    controls: {
      shift: { label: 'Mean deviation', min: -12, max: 12, step: 0.5, value: 7 },
      pupils: { label: 'Pupils in school E', min: 5, max: 100, step: 1, value: 40 },
    },
    run: sweep,
  },
  ridge: {
    controls: {
      pupils: { label: 'Pupils per school', min: 1, max: 200, step: 1, value: 40 },
      steps: { label: 'Leapfrog steps', min: 1, max: 40, step: 1, value: 8 },
    },
    run: ridge,
  },
  contrasts: {
    controls: {
      basis: { label: 'Construction', options: { negative: 'Negative sum', helmert: 'Helmert', reflection: 'Householder' }, value: 'helmert' },
      groups: { label: 'Levels', min: 3, max: 5, step: 1, value: 3 },
      shape: { label: 'Shape', options: { vector: 'One factor', tensor: 'Two factors' }, value: 'vector' },
      law: { label: 'Free prior', options: { gaussian: 'Gaussian', student: 'Student t₄' }, value: 'gaussian' },
    },
    run: contrasts,
  },
  recover: {
    controls: {
      groups: { label: 'Groups', min: 2, max: 40, step: 1, value: 5 },
      prior,
      theta: { label: 'Grand mean', min: -2, max: 2, step: 0.1, value: 1.5 },
      z: { label: 'Standard normal draw', min: -2, max: 2, step: 0.1, value: 0.5 },
    },
    run: recover,
  },
  'school-fit': {
    controls: {
      pupils: { label: 'Pupils per school', min: 1, max: 200, step: 1, value: 10 },
      groups: { label: 'Schools', min: 2, max: 50, step: 1, value: 5 },
      tau: { label: 'School SD', min: 0.5, max: 12, step: 0.5, value: 6 },
      prior: { label: 'Population prior SD', min: 0.5, max: 12, step: 0.5, value: 4 },
      view: { label: 'Compare', options: { intervals: 'Intervals', draws: 'Draws' }, value: 'intervals' },
    },
    run: schoolFit,
  },
  together: {
    controls: {
      theta: { label: 'Fitted intercept', min: -2, max: 2, step: 0.1, value: 1.5 },
      innovation: { label: 'Initial shift A', min: -2, max: 2, step: 0.1, value: 1 },
      xbar: { label: 'Predictor average', min: -2, max: 2, step: 0.1, value: 0 },
      rho: { label: 'Correlation in B', min: -0.9, max: 0.9, step: 0.1, value: 0.4 },
    },
    run: together,
  },
  scales: {
    controls: {
      precision: { label: 'Group 3 precision', min: 0.1, max: 8, step: 0.1, value: 3 },
      contrast: { label: 'Group 3 contrast', min: -2, max: 2, step: 0.1, value: 1.5 },
      prior,
    },
    run: scales,
  },
  information: {
    controls: {
      first: { label: 'Group 1 count', min: 0, max: 20, step: 1, value: 8 },
      second: { label: 'Group 2 count', min: 0, max: 20, step: 1, value: 3 },
      prior,
      tau: { label: 'Group SD', min: 0.1, max: 3, step: 0.1, value: 1 },
    },
    run: information,
  },
  centering: {
    controls: {
      mode: { label: 'Scaling', options: { physical: 'Physical', mixed: 'Partial', unit: 'Unit' }, value: 'mixed' },
      tau: { label: 'Group SD', min: 0.1, max: 3, step: 0.1, value: 0.4 },
      weak: { label: 'Group 1 precision', min: 0.05, max: 1, step: 0.05, value: 0.1 },
      strong: { label: 'Group 3 precision', min: 1, max: 30, step: 1, value: 9 },
    },
    run: centering,
  },
};
