// Paper 2, Supplementary Notes 4 and 5. The examples do no posterior fitting.
import { pnorm, qnorm } from '../lib/normal.js';

/** @param {number[]} values */
const sum = values => values.reduce((a, b) => a + b, 0);
const levels = [6, 8, 9];

// The gradient is additive, so the cell probabilities factor. This reduces
// the variance calculation for each squared projector row to three 1-D sums.
function referenceErrors() {
  const gradients = levels.map(n => Array.from({length: n}, (_, i) => 2 * i / (n - 1) - 1));
  const rms = Math.sqrt(sum(gradients.map(g => sum(g.map(x => x ** 2)) / g.length)));
  const axisVariance = gradients.map(g => {
    const weights = g.map(x => Math.exp(0.75 * x / rms));
    const total = sum(weights);
    return weights.map((_, i) => sum(weights.map((w, j) =>
      (Number(i === j) - 1 / g.length) ** 2 * total / w)));
  });
  const se = axisVariance[0].flatMap(a => axisVariance[1].flatMap(b =>
    axisVariance[2].map(c => Math.sqrt(a * b * c / 2160))));
  se.sort((a, b) => a - b);
  return { min: se[0], delta: (se[215] + se[216]) / 2, max: se[431] };
}

// Table S9. Each row summarizes 100 planted tables with checks on both
// sampled coordinates and reported interactions. Rates in percent.
const designs = {
  sparse: { two: [1, 27.56, 16.75], five: [0, 51.88, 36.31], many: [14, 86.19, 80.06] },
  dense: { two: [0, 34.34, 28.03], five: [0, 56.86, 51.89], many: [25, 89.40, 88.74] },
};

/** @param {{pattern:keyof typeof designs,counts:keyof typeof designs.sparse}} p */
function plant({ pattern, counts }) {
  const perCell = { two: 2, five: 5, many: 25 }[counts];
  const reference = referenceErrors();
  const [a, b, c] = pattern === 'sparse' ? [2, 2, 4] : [4, 4, 6];
  // One deterministic placement. Consecutive levels are paired on each
  // axis. The first and second halves of the cubes have different strengths.
  const slices = Array.from({length: 9}, (_, k) => Array.from({length: 6}, (_, i) =>
    Array.from({length: 8}, (_, j) => {
      if (i >= a || j >= b || k >= c) return 0;
      const block = Math.floor(k / 2) * a * b / 4 + Math.floor(i / 2) * b / 2 + Math.floor(j / 2);
      const sign = (-1) ** (i + j + k + block);
      return sign * (block < a * b * c / 16 ? 1.5 : 4) * reference.delta;
    })));
  const [popPasses, gdpPower, ebPower] = designs[pattern][counts];
  return { slices, active: a * b * c, reference, medianSE: reference.delta * Math.sqrt(5 / perCell),
    sampleSize: 432 * perCell, reported: { popPasses, gdpPower, ebPower } };
}

// Illustrative marginal posterior distributions in units of delta.
/** @type {[string,number,number][]} */
const marginals = [
  ['A', 1.4, 0.40], ['B', -0.36, 0.13], ['C', 0.91, 0.35],
  ['D', -1.1, 0.37], ['E', 0.61, 0.50], ['F', -0.24, 0.57],
];

/** @param {{threshold:number,budget:number}} p */
function rank({ threshold, budget }) {
  const rows = marginals.map(([cell, mean, sd]) => ({
    cell, mean, sd, risk: pnorm(threshold, Math.abs(mean), sd),
  })).sort((a, b) => a.risk - b.risk);
  let total = 0;
  const ranked = rows.map((row, i) => {
    total += row.risk;
    const average = total / (i + 1);
    return { ...row, average, call: average <= budget / 100 };
  });
  const calls = ranked.filter(row => row.call);
  return { ranked, count: calls.length, expectedFDP: calls.length ? calls[calls.length - 1].average : 0 };
}

// A 2 × 2 version of Note 4.3. The projector's first row has entries
// ±1/4, so a step of t in cell counts is a multiplier of 4t.
/** @param {{count:number,target:number}} p */
function profile({ count, target }) {
  const adjusted = [count, 6, 5, 8].map(y => y + 0.5);
  const signs = [1, -1, -1, 1];
  /** @param {number[]} fitted */
  const contrast = fitted => sum(fitted.map((v, i) => signs[i] * Math.log(v))) / 4;
  /** @param {number} b */
  function at(b) {
    let lo = -Math.min(adjusted[0], adjusted[3]);
    let hi = Math.min(adjusted[1], adjusted[2]);
    for (let i = 0; i < 52; i++) {
      const mid = (lo + hi) / 2;
      if (contrast(adjusted.map((v, j) => v + signs[j] * mid)) < b) lo = mid;
      else hi = mid;
    }
    const step = (lo + hi) / 2;
    const fitted = adjusted.map((v, i) => v + signs[i] * step);
    const deviance = Math.max(0, 2 * sum(adjusted.map((v, i) => v * Math.log(v / fitted[i]))));
    return { b, fitted, deviance };
  }
  return { adjusted, estimate: contrast(adjusted), profile: at(target), nullScore: Math.sqrt(at(0).deviance),
    curve: Array.from({length: 101}, (_, i) => at(i / 50 - 1)) };
}

// Table S7. Each row gives signed power and mean FDP at the 5% and 10%
// targets, then correct weak/strong signs and false/total calls at 10%.
/** @type {[string, number, number, number, number, number, number, number, number][]} */
const decisions = [
  ['Restricted GDP', 48.4, 2.1, 51.9, 7.3, 90, 740, 79, 909],
  ['Horseshoe', 37.6, 4.3, 39.0, 7.0, 24, 600, 57, 681],
  ['Mixed-model EB', 31.5, 2.8, 36.3, 8.4, 73, 508, 73, 654],
  ['Normal', 30.8, 3.3, 34.0, 8.4, 67, 477, 74, 618],
  ['Screened LR', 26.1, 0.8, 30.4, 7.7, 42, 445, 44, 531],
  ['Joint EB', 20.3, 1.6, 28.4, 9.5, 45, 409, 70, 524],
  ['Mixture EB', 25.5, 5.0, 26.6, 5.8, 60, 365, 1669, 2094],
];

/** @param {{target:string, method:string}} params */
function power({ target, method }) {
  const limit = target === 'five' ? 5 : 10;
  const rows = decisions.map(([name, p5, f5, p10, f10, weak, strong, errors, calls]) => ({
    name, power: limit === 5 ? p5 : p10, meanFDP: limit === 5 ? f5 : f10,
    counts: limit === 10 ? { weak, strong, errors, calls } : null,
  }));
  return { limit, rows, selected: rows.findIndex(r => r.name === method) };
}

// Table S8. Numerator and denominator count strong planted effects.
/** @type {[string,number[],number[],number[]][]} */
const strong = [
  ['Restricted GDP', [496, 800], [496, 740], [383, 477]],
  ['Normal', [2, 792], [2, 477], [2, 477]],
  ['Mixed EB', [9, 800], [9, 508], [9, 477]],
  ['Joint EB', [0, 800], [0, 409], [0, 477]],
  ['Mixture EB', [297, 800], [278, 365], [273, 477]],
  ['Wald', [708, 800], [430, 445], [451, 477]],
];

/** @param {{selection:'before'|'own'|'common'}} p */
function coverage({ selection }) {
  const index = { before: 1, own: 2, common: 3 }[selection];
  return { rows: strong.map(([method, ...groups]) => {
    const [covered, total] = groups[index - 1];
    return { method, covered, total, rate: covered / total };
  }) };
}

/** @param {{difference:number,labs:number,heterogeneity:number,population:number}} p */
function laboratory({ difference, labs, heterogeneity, population }) {
  const variance = heterogeneity ** 2;
  const weight = population ** 2 / (population ** 2 + variance / labs);
  const mean = weight * difference;
  const conditional = weight * variance / labs;
  /** @param {number} v */
  function distribution(v) {
    const sd = Math.sqrt(v);
    const half = qnorm(0.975) * sd;
    return { sd, lower: mean - half, upper: mean + half, positive: pnorm(mean / sd) };
  }
  return { mean, weight, populationMean: distribution(conditional), newLab: distribution(conditional + variance) };
}

/** @param {{replicates:number,between:number,noise:number}} p */
function prism({ replicates, between, noise }) {
  const raw = [-2.6, -1.4, -0.8, 0.4];
  const weight = between ** 2 / (between ** 2 + noise ** 2 / replicates);
  const grand = sum(raw) / raw.length;
  // Prior N(0, 5²) on the shared mean. Integrate it at these fixed scales.
  const mean = grand * 25 / (25 + (between ** 2 + noise ** 2 / replicates) / raw.length);
  return { weight, mean, raw, pooled: raw.map(y => weight * y + (1 - weight) * mean) };
}

/** @param {{respondents:number,shift:number,interaction:number}} p */
function shed({ shift, interaction, respondents }) {
  // A common shift in both low-income logits changes its share of the
  // joint table but cancels in the conditional outcome probability.
  const logits = [[shift, shift - 2 + interaction], [0, -2]];
  const total = sum(logits.flat().map(Math.exp));
  const groups = logits.map(([no, yes]) => ({
    joint: [Math.exp(no) / total, Math.exp(yes) / total],
    unable: 1 / (1 + Math.exp(no - yes)),
  }));
  const gap = groups[0].unable - groups[1].unable;
  const variance = sum(groups.map(g => g.unable * (1 - g.unable))) / respondents;
  return { groups, gap, sd: Math.sqrt(variance) };
}

/** @param {{older:number,change:number}} p */
function nhanes({ older, change }) {
  // Illustrative stratum means for less than high school and college, in mmHg.
  const means = { women: [[119, 117], [143, 137 + change]], men: [[124, 121], [140, 138]] };
  /** @param {number[][]} strata */
  function standardize(strata) {
    const [low, college] = strata[0].map((young, j) => young + (strata[1][j] - young) * older / 100);
    return { low, college, gradient: college - low };
  }
  const women = standardize(means.women);
  const men = standardize(means.men);
  return { means, women, men, contrast: women.gradient - men.gradient };
}

export const models = {
  signals: {
    controls: {
      pattern: { label: 'Planted effects', options: { sparse: '16 cells', dense: '96 cells' }, value: 'sparse' },
      counts: { label: 'Mean count per cell', options: { two: '2', five: '5', many: '25' }, value: 'five' },
    },
    run: plant,
  },
  calls: {
    controls: {
      threshold: { label: 'Minimum magnitude in δ units', min: 0, max: 1.5, step: 0.05, value: 0.5, hint: 'Set to zero to count only sign errors.' },
      budget: { label: 'Mean risk budget (%)', min: 1, max: 25, step: 1, value: 10 },
    },
    run: rank,
  },
  screening: {
    controls: {
      count: { label: 'Upper left count', min: 0, max: 35, step: 1, value: 19 },
      target: { label: 'Hypothesized interaction', min: -1, max: 1, step: 0.02, value: 0 },
    },
    run: profile,
  },
  power: {
    controls: {
      target: { label: 'Target FDR', options: { five: '5%', ten: '10%' }, value: 'ten' },
      method: { label: 'Inspect a method', options: Object.fromEntries(decisions.map(([name]) => [name, name])), value: 'Restricted GDP' },
    },
    run: power,
  },
  coverage: {
    controls: {
      selection: { label: 'Strong effects to score', options: { before: 'Before selection', own: 'Each method’s calls', common: 'Normal model’s calls' }, value: 'before' },
    },
    run: coverage,
  },
  laboratory: {
    controls: {
      difference: { label: 'Observed average d', min: -1, max: 1, step: 0.05, value: 0.45 },
      labs: { label: 'Observed laboratories', min: 2, max: 20, step: 1, value: 3 },
      heterogeneity: { label: 'SD across laboratories', min: 0.1, max: 1.5, step: 0.05, value: 0.55 },
      population: { label: 'Prior SD of the population mean', min: 0.1, max: 1.5, step: 0.05, value: 0.75 },
    },
    run: laboratory,
  },
  prism: {
    controls: {
      replicates: { label: 'Training measurements per line', min: 1, max: 10, step: 1, value: 2 },
      between: { label: 'SD between lines', min: 0.1, max: 2, step: 0.1, value: 0.6 },
      noise: { label: 'Measurement SD', min: 0.1, max: 2, step: 0.1, value: 1 },
    },
    run: prism,
  },
  shed: {
    controls: {
      shift: { label: 'Shift both low-income logits', min: -3, max: 3, step: 0.1, value: 0 },
      interaction: { label: 'Low-income increment in log odds', min: -2, max: 3, step: 0.1, value: 1 },
      respondents: { label: 'Held out per group', min: 5, max: 250, step: 1, value: 25 },
    },
    run: shed,
  },
  nhanes: {
    controls: {
      older: { label: 'Older adults in the reference (%)', min: 0, max: 100, step: 1, value: 60 },
      change: { label: 'Change for older college women (mmHg)', min: -5, max: 5, step: 0.5, value: 0 },
    },
    run: nhanes,
  },
};
