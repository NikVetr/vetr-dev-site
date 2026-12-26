// Teaching examples for Paper 2, Supplementary Notes 2 and 3.
import { mulberry32 } from '../../shared/rng.js';
import { standardNormal } from '../lib/normal.js';

/** @param {{mode:'joint'|'separate', variance:number, seed:number}} params */
function jointCheck({ mode, variance, seed }) {
  // Under A + B = 1 the two conditional variances coincide.
  const v = variance / (1 + variance);
  const rng = mulberry32(seed);
  const points = Array.from({ length: 96 }, () => {
    const x = Math.sqrt(v) * standardNormal(rng);
    const y = Math.sqrt(v) * standardNormal(rng);
    return [1 - v + x, v + (mode === 'joint' ? -x : y)];
  });
  return { points, means: [1 - v, v], variance: v,
    covariance: mode === 'joint' ? -v : 0, sumSD: mode === 'joint' ? 0 : Math.sqrt(2 * v) };
}

// Discrete two-sided KS tail, accumulated at first crossing to preserve small
// probabilities. State j is the count allocated to bins already processed.
/** @param {number[]} counts */
export function rankTail(counts) {
  const n = counts.reduce((a, b) => a + b, 0);
  const k = counts.length;
  let boundary = 0, total = 0;
  counts.forEach((count, i) => {
    total += count;
    boundary = Math.max(boundary, Math.abs(k * total - n * (i + 1)));
  });
  if (!boundary) return { distance: 0, probability: 1 };
  let mass = new Float64Array(n + 1);
  mass[0] = 1;
  let tail = 0;
  for (let b = 0; b < k - 1; b++) {
    const next = new Float64Array(n + 1);
    const p = 1 / (k - b);
    for (let j = 0; j <= n; j++) {
      if (!mass[j]) continue;
      let prob = mass[j] * (1 - p) ** (n - j);
      for (let m = 0; m <= n - j; m++) {
        if (Math.abs((j + m) * k - (b + 1) * n) >= boundary) tail += prob;
        else next[j + m] += prob;
        prob *= (n - j - m) / (m + 1) * p / (1 - p);
      }
    }
    mass = next;
  }
  return { distance: boundary / (n * k), probability: Math.min(tail, 1) };
}

/** @param {{sampler:string, statistic:string, seed:number}} params */
function calibrate({ sampler, statistic, seed }) {
  const rng = mulberry32(seed);
  const counts = Array(21).fill(0);
  for (let i = 0; i < 200; i++) {
    const truth = standardNormal(rng);
    const y = truth + 0.5 * standardNormal(rng);
    let rank = 0;
    for (let j = 0; j < 20; j++) {
      const z = standardNormal(rng);
      const draw = sampler === 'prior' ? z : 0.8 * y + Math.sqrt(0.2) * z * (sampler === 'narrow' ? 0.5 : 1);
      if (statistic === 'effect' ? draw < truth : Math.abs(draw - y) > Math.abs(truth - y)) rank++;
    }
    counts[rank]++;
  }
  return { counts, ...rankTail(counts) };
}

/** @param {{gap:number, direct:number, recovered:number}} params */
function agreement({ gap, direct, recovered }) {
  const se = Math.hypot(direct, recovered);
  return { se, z: gap / se, low: gap - 1.96 * se, high: gap + 1.96 * se,
    inside: Math.abs(gap) <= 1.96 * se, precise: Math.abs(gap) + 1.96 * se <= 0.15 };
}

// Illustrative four-chain jobs. An attempt can fail on a sampled scalar
// (basic) or on a recovered effect (full). Bulk ESS here always exceeds 400.
const schedules = [
  { method: 'S2Z', choice: 'Centered', times: [4, 9], pass: ['basic', 'full'], ess: [1600, 1100, 800], sampled: 940 },
  { method: 'S2Z', choice: 'Partial', times: [8], pass: ['full'], ess: [2800, 2000, 1400], sampled: 1200 },
  { method: 'POP', choice: 'Centered', times: [3, 7, 12], pass: ['fail', 'basic', 'full'], ess: [820, 2200, 1600], sampled: 670 },
  { method: 'POP', choice: 'Partial', times: [16], pass: ['full'], ess: [1800, 1700, 1500], sampled: 500 },
];

/** @param {{checks:string, clock:'last'|'all'|'cumulative', summary:'minimum'|'median'|'paired'|'common'}} params */
function cost({ checks, clock, summary }) {
  const choices = schedules.map(job => {
    const stop = job.pass.findIndex(level => level === 'full' || level === checks);
    const attempts = job.times.slice(0, stop + 1);
    return { ...job, attempts, cumulative: attempts.reduce((a, b) => a + b, 0), last: job.times[stop] };
  });
  const winners = ['S2Z', 'POP'].map(method => {
    const jobs = choices.filter(job => job.method === method);
    const winner = jobs[0].cumulative < jobs[1].cumulative ? jobs[0] : jobs[1];
    const seconds = clock === 'all' ? jobs[0].cumulative + jobs[1].cumulative : winner[clock];
    const rates = winner.ess.map(n => n / seconds);
    const ordered = [...rates].sort((a, b) => a - b);
    return { ...winner, seconds, rates, minimum: Math.min(ordered[0], winner.sampled / seconds), common: ordered[0], median: ordered[1] };
  });
  const [s, p] = winners;
  const paired = s.rates.map((r, i) => r / p.rates[i]).sort((a, b) => a - b)[1];
  return { choices, winners, ratio: summary === 'paired' ? paired : s[summary] / p[summary] };
}

// Table S4 and Note 5.4. Both pass, S2Z only, POP only, neither, per second, per leapfrog.
// The rate for the full menu of regressions uses only the 1,188 same-job pairs.
/** @type {Record<'slopes'|'tables'|'counts'|'applications', [string, number, number, number, number, number|null, number|null][]>} */
const experiments = {
  slopes: [
    ['Two choices each', 6733, 105, 91, 71, 1.86, 2.04],
    ['Five choices', 1352, 19, 18, 11, 1.64, 1.92],
    ['Partial only', 1331, 62, 7, 0, 4.71, 6.05],
    ['All seven choices', 1388, 11, 1, 0, 4.39, 5.70],
  ],
  tables: [
    ['Basic checks', 1146, 54, 0, 0, 16.39, 16.26],
    ['Full, same fits', 1129, 68, 3, 0, 14.98, 14.83],
    ['Four factors¹', 348, 52, 0, 0, 73.85, 48.16],
  ],
  counts: [
    ['Direct POP', 2559, 41, 0, 0, 7.70, 9.00],
    ['Hybrids allowed', 2593, 7, 0, 0, 2.98, 2.80],
    ['Different priors²', 596, 191, 0, 13, 0.55, 0.67],
  ],
  applications: [
    ['SHED, 3,000', 3, 2, 0, 0, 10.01, 3.57],
    ['SHED, 6,000', 2, 1, 0, 2, 5.74, 2.86],
    ['NHANES, t₅', 2, 3, 0, 0, 55.76, 68.42],
    ['CES, six factors', 0, 5, 0, 0, null, null],
  ],
};
/** @param {{design:keyof typeof experiments, unit:string}} params */
function benchmark({ design, unit }) {
  const rows = experiments[design].map(([label, both, sOnly, pOnly, neither, time, work]) => ({
    label, both, sOnly, pOnly, neither, total: both + sOnly + pOnly + neither,
    ratePairs: label === 'All seven choices' ? 1188 : both, ratio: unit === 'time' ? time : work,
  }));
  return { rows };
}

/** @param {{rho:number, share:number, seed:number}} params */
function refresh({ rho, share, seed }) {
  // Marginal variance one, with independent new conditional errors.
  const rng = mulberry32(seed);
  let m = standardNormal(rng);
  const trace = Array.from({ length: 80 }, () => {
    m = rho * m + Math.sqrt(1 - rho * rho) * standardNormal(rng);
    const mean = Math.sqrt(share) * m;
    return { mean, draw: mean + Math.sqrt(1 - share) * standardNormal(rng) };
  });
  return { trace, lagOne: rho * share, meanVariance: share, residualVariance: 1 - share,
    inflation: 1 + 2 * share * rho / (1 - rho) };
}

/** @param {{n:number, fraction:number}} params */
function metric({ n, fraction }) {
  // P has diagonal 1 + n and off-diagonal n. The chosen mass matrix
  // retains a fraction of the latter, so its eigenvectors coincide with P's.
  const sum = (1 + 2 * n) / (1 + (1 + fraction) * n);
  const difference = 1 / (1 + (1 - fraction) * n);
  return { sum, difference, frequencyRatio: Math.sqrt(sum / difference), correlation: -n / (1 + n) };
}

/** @param {{n:number, m:number, tau:number}} params */
function integrate({ n, m, tau }) {
  // Two means share a row effect of SD 0.5, with independent cell effects.
  const d1 = 1 / n + tau ** 2, d2 = 1 / m + tau ** 2;
  const v = (d1 + d2) / 2;
  const covariance = (d1 - d2) / 2;
  return { cells: [[d1 + 0.25, 0.25], [0.25, d2 + 0.25]],
    rotated: [[v + 0.5, covariance], [covariance, v]],
    correlation: covariance / Math.sqrt((v + 0.5) * v),
    contrastWeight: n === m ? tau ** 2 / v : null };
}

const seed = { label: 'Random seed', min: 1, max: 100, step: 1, value: 17 };

export const models = {
  'check-draw': {
    controls: {
      mode: { label: 'Recovery', options: { joint: 'Joint', separate: 'Independent' }, value: 'joint' },
      variance: { label: 'Prior variance of B', min: 0.1, max: 4, step: 0.1, value: 1 },
      seed,
    }, run: jointCheck,
  },
  ranks: {
    controls: {
      sampler: { label: 'Draws from', options: { posterior: 'Exact posterior', prior: 'Prior only', narrow: 'Half the posterior SD' }, value: 'posterior' },
      statistic: { label: 'Rank the', options: { effect: 'Effect', likelihood: 'Log likelihood' }, value: 'effect' },
      seed,
    }, run: calibrate,
  },
  agreement: {
    controls: {
      gap: { label: 'Quantile difference', min: -0.25, max: 0.25, step: 0.005, value: 0.05 },
      direct: { label: 'POP Monte Carlo SE', min: 0.005, max: 0.1, step: 0.005, value: 0.01 },
      recovered: { label: 'S2Z Monte Carlo SE', min: 0.005, max: 0.1, step: 0.005, value: 0.01 },
    }, run: agreement,
  },
  retries: {
    controls: {
      checks: { label: 'Diagnostic checks', options: { basic: 'Basic', full: 'Full' }, value: 'basic' },
      clock: { label: 'Charge for', options: { last: 'Passing attempt', cumulative: 'Through first pass', all: 'Both choices' }, value: 'last' },
      summary: { label: 'Rate comparison', options: { minimum: 'All checked · minimum', common: 'Common · minimum', median: 'Common · median', paired: 'Median of paired ratios' }, value: 'minimum' },
    }, run: cost,
  },
  benchmarks: {
    controls: {
      design: { label: 'Experiment', options: { slopes: 'Multilevel regressions', tables: 'Factorial models', counts: 'Multinomial tables', applications: 'Survey applications' }, value: 'slopes' },
      unit: { label: 'ESS per', options: { time: 'Chain-second', work: 'Leapfrog' }, value: 'time' },
    }, run: benchmark,
  },
  refresh: {
    controls: {
      rho: { label: 'Persistence of retained state', min: 0, max: 0.99, step: 0.01, value: 0.92 },
      share: { label: 'Variance in conditional mean', min: 0, max: 1, step: 0.01, value: 0.35 },
      seed,
    }, run: refresh,
  },
  metric: {
    controls: {
      n: { label: 'Replicates', min: 1, max: 192, step: 1, value: 24 },
      fraction: { label: 'Off-diagonal fraction', min: 0, max: 1, step: 0.01, value: 0.4, hint: '0 is diagonal. 1 gives the exact Gaussian metric.' },
    }, run: metric,
  },
  integrate: {
    controls: {
      n: { label: 'Observations in cell 1', min: 1, max: 40, step: 1, value: 12 },
      m: { label: 'Observations in cell 2', min: 1, max: 40, step: 1, value: 12 },
      tau: { label: 'Cell effect SD', min: 0, max: 0.8, step: 0.02, value: 0.2 },
    }, run: integrate,
  },
};
