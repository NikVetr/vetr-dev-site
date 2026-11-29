import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ForecastCalibrationError, formatTable, parseTable, submit } from '../core/index.js';
import { mulberry32 } from '../../shared/rng.js';

const here = (/** @type {string} */ path) => fileURLToPath(new URL(path, import.meta.url));
const exampleCsv = readFileSync(here('../examples/synthetic.csv'), 'utf8');

/** Item-level predictions from [probability, count, hits] rows. */
const expand = (/** @type {number[][]} */ rows) => rows.flatMap(([p, n, hits]) => Array.from({ length: n }, (_, k) => ({ probability: p, outcome: k < hits })));

/** Throws and returns the ForecastCalibrationError. */
function rejection(/** @type {unknown} */ request) {
  try {
    submit(request);
  } catch (error) {
    assert.ok(error instanceof ForecastCalibrationError);
    assert.equal(error.code, 'invalid_request');
    return error;
  }
  assert.fail('request was accepted');
}

test('simulated log-loss null matches the closed-form mean and variance', () => {
  // Spread-out probabilities, so every term of both sums matters.
  const rng = mulberry32(7);
  const predictions = Array.from({ length: 200 }, () => ({ probability: 0.02 + 0.96 * rng(), outcome: rng() < 0.5 }));
  const S = 100000;
  const { expected, simulated } = submit({ predictions, simulations: S, plotWorlds: 0, seed: 3 }).logLoss;
  assert.ok(Math.abs(simulated.mean - expected.mean) < 4 * expected.sd / Math.sqrt(S), `mean ${simulated.mean} vs ${expected.mean}`);
  assert.ok(Math.abs(simulated.sd - expected.sd) < 6 * expected.sd / Math.sqrt(2 * S), `sd ${simulated.sd} vs ${expected.sd}`);

  // The closed forms themselves, for one 90% prediction:
  // E = -(0.9 log 0.9 + 0.1 log 0.1), Var = 0.9 * 0.1 * log(9)^2.
  const one = submit({ predictions: [{ probability: 0.9, outcome: true }], simulations: 100, plotWorlds: 0 }).logLoss;
  assert.ok(Math.abs(one.expected.mean - -(0.9 * Math.log(0.9) + 0.1 * Math.log(0.1))) < 1e-15);
  assert.ok(Math.abs(one.expected.sd - Math.sqrt(0.09) * Math.log(9)) < 1e-15);
});

// From tests/r-reference.R: the original playingPreds.R and 2021-SA-predictions.R
// code, R 4.6.1, 1e5 simulations, set.seed(2019). `strict` is the 2019 rule (worlds
// strictly beyond the observed value, as a share); `inclusive` is the tool's rule
// (ties included, (1 + count) / (1 + S)) on the same R worlds.
const R_REFERENCE = {
  playingPreds2019: {
    predictions: expand([[0.5, 8, 5], [0.6, 22, 14], [0.7, 13, 8], [0.8, 18, 16], [0.9, 25, 24], [0.95, 9, 8], [0.99, 4, 4]]),
    weighted: { statistic: 0.00518587035859763, strict: 0.7812, inclusive: 0.781272187278127 },
    unweighted: { statistic: 0.00563469711890457, strict: 0.74123, inclusive: 0.741322586774132 },
    logLoss: { statistic: 43.967015692082, strict: 0.75142, inclusive: 0.751962480375196 },
    // qbinom(0.025 and 0.975, n, p), in hits
    low: [1, 9, 6, 11, 19, 7, 3], high: [7, 18, 12, 17, 25, 9, 4],
  },
  synthetic: {
    predictions: parseTable(exampleCsv),
    weighted: { statistic: 0.053764880952381, strict: 0.08053, inclusive: 0.0807791922080779 },
    unweighted: { statistic: 0.0526105442176871, strict: 0.09853, inclusive: 0.0985990140098599 },
    logLoss: { statistic: 26.1453942610862, strict: 0.4206, inclusive: 0.42159578404216 },
    low: [0, 0, 0, 1, 2, 3, 3, 3, 1], high: [2, 3, 3, 5, 7, 8, 7, 5, 2],
  },
};

/** The three statistics with their p-values, in R_REFERENCE's shape. @param {ReturnType<typeof submit>} result */
const tests = (result) => ({ weighted: result.calibration.weighted, unweighted: result.calibration.unweighted, logLoss: { ...result.logLoss, statistic: result.logLoss.total } });

/** Whether two Monte Carlo p-values from S1 and S2 worlds agree within 4 standard errors. @param {number} a @param {number} b @param {number} S1 @param {number} S2 */
const agree = (a, b, S1, S2) => Math.abs(a - b) < 4 * Math.sqrt(b * (1 - b) * (1 / S1 + 1 / S2));

for (const [name, ref] of Object.entries(R_REFERENCE)) {
  test(`reproduces the R reference: ${name}`, () => {
    const S = 100000;
    const result = submit({ predictions: ref.predictions, simulations: S, plotWorlds: 0, seed: 1 });
    for (const [key, js] of Object.entries(tests(result))) {
      const r = ref[/** @type {'weighted' | 'unweighted' | 'logLoss'} */ (key)];
      assert.ok(Math.abs(js.statistic - r.statistic) / r.statistic < 1e-12, key);
      // Monte Carlo p-values: JS and R draw different worlds.
      assert.ok(agree(js.p, r.inclusive, S, S), `${key} p ${js.p} vs R ${r.inclusive}`);
      assert.equal(js.p, (1 + js.atLeast) / (1 + S));
    }
    assert.deepEqual(result.bins.map((bin) => Math.round(bin.interval[0] * bin.n)), ref.low);
    assert.deepEqual(result.bins.map((bin) => Math.round(bin.interval[1] * bin.n)), ref.high);
  });
}

/**
 * Recounts a result's simulated worlds, which must all be returned (plotWorlds =
 * simulations, distinct bins): how many are strictly greater than the observed
 * statistic, as the 2019 rule and this tool before 2026-11 counted them, and how many
 * at least reach it with the core's tie tolerance. The statistics are computed in the
 * core's order of operations, so they are bit-identical to its own.
 * @param {ReturnType<typeof submit>} result
 */
function recount(result) {
  const { bins, n } = result;
  const stats = (/** @type {number[]} */ hits) => {
    let weighted = 0;
    let unweighted = 0;
    let logLoss = 0;
    hits.forEach((h, b) => {
      const p = bins[b].meanProbability;
      logLoss += h * -Math.log(p) + (bins[b].n - h) * -Math.log1p(-p);
      const squared = (h / bins[b].n - p) ** 2;
      weighted += squared * (bins[b].n / n);
      unweighted += squared;
    });
    return { weighted, unweighted: unweighted / bins.length, logLoss };
  };
  const observed = stats(bins.map((bin) => bin.hits));
  const worlds = result.worlds.map(stats);
  return Object.fromEntries(/** @type {const} */ (['weighted', 'unweighted', 'logLoss']).map((key) => {
    const t = observed[key];
    return [key, { strict: worlds.filter((w) => w[key] > t).length, atLeast: worlds.filter((w) => w[key] >= t - 1e-9 * t).length }];
  }));
}

test('p-values count ties, departing from the strict rule of playingPreds.R', () => {
  // The strict shares are what this tool reported before, with the same seed and worlds.
  const S = 10000;
  const cases = [
    { predictions: R_REFERENCE.playingPreds2019.predictions, strict: { weighted: 0.7775, unweighted: 0.7367, logLoss: 0.7459 } },
    { predictions: expand([[0.7, 20, 18]]), strict: { weighted: 0.027, unweighted: 0.027, logLoss: 0.9647 } },
  ];
  for (const { predictions, strict } of cases) {
    const result = submit({ predictions, simulations: S, plotWorlds: S, seed: 1 });
    const counts = recount(result);
    for (const [key, js] of Object.entries(tests(result))) {
      const count = counts[/** @type {'weighted' | 'unweighted' | 'logLoss'} */ (key)];
      assert.equal(js.atLeast, count.atLeast, key);
      assert.equal(js.p, (1 + count.atLeast) / (1 + S), key);
      assert.equal(count.strict / S, strict[/** @type {'weighted' | 'unweighted' | 'logLoss'} */ (key)], key);
    }
  }
  // On the 2019 record the strict shares are also R's 2019 values, up to Monte Carlo error.
  const counts = recount(submit({ predictions: R_REFERENCE.playingPreds2019.predictions, simulations: S, plotWorlds: S, seed: 1 }));
  for (const [key, count] of Object.entries(counts)) {
    const r = R_REFERENCE.playingPreds2019[/** @type {'weighted' | 'unweighted' | 'logLoss'} */ (key)];
    assert.ok(agree(count.strict / S, r.strict, S, 100000), `${key} strict ${count.strict / S} vs R ${r.strict}`);
  }
});

/** Binomial(n, p) probabilities of 0..n hits. @param {number} n @param {number} p */
function binomial(n, p) {
  const pmf = [];
  let choose = 1;
  for (let k = 0; k <= n; k++) {
    pmf.push(choose * p ** k * (1 - p) ** (n - k));
    choose = choose * (n - k) / (k + 1);
  }
  return pmf;
}

test('tied statistics: exact p-values for records at one probability', () => {
  const S = 100000;
  const pmf = binomial(20, 0.7);
  /** Exact P(statistic >= observed) for 20 predictions at 70% with h hits. @param {number} h @param {(k: number) => number} stat */
  const exact = (h, stat) => pmf.reduce((sum, q, k) => sum + (stat(k) >= stat(h) - 1e-12 ? q : 0), 0);
  const squaredGap = (/** @type {number} */ k) => (k / 20 - 0.7) ** 2;
  const loss = (/** @type {number} */ k) => -k * Math.log(0.7) - (20 - k) * Math.log(0.3);

  // 18 of 20: the strict rule's 0.025 left out the worlds with 10 or 18 hits, which tie.
  const r18 = submit({ predictions: expand([[0.7, 20, 18]]), simulations: S, plotWorlds: 0, seed: 1 });
  assert.ok(Math.abs(exact(18, squaredGap) - 0.0834) < 5e-5);
  for (const { p } of [r18.calibration.weighted, r18.calibration.unweighted]) assert.ok(agree(p, exact(18, squaredGap), S, Infinity), `p ${p}`);
  assert.ok(agree(r18.logLoss.p, exact(18, loss), S, Infinity), `log loss p ${r18.logLoss.p}`);

  // 14 of 20 at 70% is exactly calibrated, and a single 50% prediction scores the same
  // either way, as does any all-50% record's log loss: every world ties, so p = 1.
  const r14 = submit({ predictions: expand([[0.7, 20, 14]]), simulations: 1000, plotWorlds: 0 });
  assert.equal(r14.calibration.weighted.p, 1);
  for (const outcome of [true, false]) {
    const one = submit({ predictions: [{ probability: 0.5, outcome }], simulations: 1000, plotWorlds: 0 });
    assert.deepEqual([one.calibration.weighted.p, one.calibration.unweighted.p, one.logLoss.p], [1, 1, 1]);
  }
  // (9 hits computes one ulp above 3 or 4 hits, so this also needs the tie tolerance)
  assert.equal(submit({ predictions: expand([[0.5, 10, 9]]), simulations: 1000, plotWorlds: 0 }).logLoss.p, 1);

  // No world as extreme: the smallest p S worlds can give, 1 / (S + 1), not 0.
  const extreme = submit({ predictions: expand([[0.99, 40, 0]]), simulations: 1000, plotWorlds: 0 });
  assert.deepEqual([extreme.calibration.weighted.atLeast, extreme.calibration.weighted.p], [0, 1 / 1001]);
});

test('a calibrated forecaster gets p <= 0.05 at most 5% of the time; the strict rule fails this', () => {
  // Every record of 20 predictions at 70% (0 to 20 hits), weighted by its probability
  // for a calibrated forecaster, with the same simulated worlds for each.
  const pmf = binomial(20, 0.7);
  let rejected = 0;
  let rejectedStrict = 0;
  pmf.forEach((q, h) => {
    const result = submit({ predictions: expand([[0.7, 20, h]]), simulations: 10000, plotWorlds: 10000, seed: 2 });
    if (result.calibration.weighted.p <= 0.05) rejected += q;
    if (recount(result).weighted.strict / 10000 <= 0.05) rejectedStrict += q;
  });
  assert.ok(rejected <= 0.05, `rejection rate ${rejected}`);
  // 0.053: strictly, 18 hits are rejected but 10, equally far from 14, are not, since
  // their gap computes a few ulps smaller (exact arithmetic would give 0.083).
  assert.ok(rejectedStrict > 0.05, `strict rejection rate ${rejectedStrict}`);
});

test('the same seed gives the same result; another seed gives other worlds', () => {
  const request = { table: exampleCsv, simulations: 2000, plotWorlds: 50, seed: 11 };
  assert.deepEqual(submit(request), submit(request));
  assert.notDeepEqual(submit(request).worlds, submit({ ...request, seed: 12 }).worlds);
});

test('equal-width bins put a probability on an edge in the upper bin', () => {
  const predictions = [0.29, 0.3, 0.35, 0.71].map((probability) => ({ probability, outcome: true }));
  const { bins } = submit({ predictions, bins: 100, simulations: 100, plotWorlds: 0 });
  assert.deepEqual(bins.map((bin) => bin.label), ['[29%, 30%)', '[30%, 31%)', '[35%, 36%)', '[71%, 72%)']);
  const coarse = submit({ predictions, bins: 10, simulations: 100, plotWorlds: 0 }).bins;
  assert.deepEqual(coarse.map((bin) => [bin.label, bin.n]), [['[20%, 30%)', 1], ['[30%, 40%)', 2], ['[70%, 80%)', 1]]);
  assert.ok(Math.abs(coarse[1].meanProbability - 0.325) < 1e-15);
});

test('rejects unknown fields, bad values and 0 or 1 probabilities with typed issues', () => {
  const issues = (/** @type {unknown} */ request) => rejection(request).issues.map((issue) => [issue.code, issue.path]);
  assert.deepEqual(issues({ predictions: [{ probability: 0.6, outcome: true, note: 'x' }], colour: 'red' }), [
    ['unknown_field', 'colour'],
    ['unknown_field', 'predictions[0].note'],
  ]);
  assert.deepEqual(issues({ predictions: [{ probability: 0, outcome: false }, { probability: 1, outcome: true }] }), [
    ['out_of_range', 'predictions[0].probability'],
    ['out_of_range', 'predictions[1].probability'],
  ]);
  assert.match(rejection({ predictions: [{ probability: 1, outcome: true }] }).message, /infinite log loss/);
  assert.deepEqual(issues({ predictions: [{ probability: '0.7', outcome: 'yes' }, { outcome: 1 }] }), [
    ['wrong_type', 'predictions[0].probability'],
    ['wrong_type', 'predictions[0].outcome'],
    ['missing_field', 'predictions[1].probability'],
  ]);
  assert.deepEqual(issues({ predictions: [], table: 'probability,outcome\n0.5,1' }), [['conflicting_fields', '']]);
  assert.deepEqual(issues({ simulations: 2000 }), [['missing_field', 'predictions']]);
  assert.deepEqual(issues({ predictions: [{ probability: 0.5, outcome: 1 }], simulations: 1.5, bins: 1, interval: 95, seed: -1 }), [
    ['wrong_type', 'bins'],
    ['wrong_type', 'simulations'],
    ['out_of_range', 'interval'],
    ['out_of_range', 'seed'],
  ]);
  assert.deepEqual(issues({ predictions: [{ probability: 0.5, outcome: 1 }], simulations: 100, plotWorlds: 200 }), [['out_of_range', 'plotWorlds']]);
  assert.deepEqual(issues([]), [['wrong_type', '']]);
});

test('reads CSV and TSV tables and reports problems by line', () => {
  const csv = 'Text,Probability,Outcome\n"Rain, then sun",70%,yes\n\n"She said ""no""",.25,0\n';
  assert.deepEqual(parseTable(csv), [
    { text: 'Rain, then sun', probability: 0.7, outcome: 1 },
    { text: 'She said "no"', probability: 0.25, outcome: 0 },
  ]);
  assert.deepEqual(parseTable('outcome\tprobability\ntrue\t0.9\n'), [{ text: '', probability: 0.9, outcome: 1 }]);
  assert.deepEqual(parseTable(formatTable(parseTable(exampleCsv))), parseTable(exampleCsv));

  const problems = (/** @type {string} */ table) => rejection({ table }).issues.map((issue) => [issue.line, issue.message]);
  assert.deepEqual(problems('prediction,probability,outcome\nx,0.5,1'), [
    [1, 'unknown column "prediction" in the header; the columns are text (optional), probability and outcome'],
  ]);
  assert.deepEqual(problems('probability,outcome\n0.5,1\nabc,1\n100%,0\n0.4,maybe\n0.4'), [
    [3, 'probability "abc" is not a number like 0.7 or a percentage like 70%'],
    [4, 'probability 100% is exactly 1: a 0% or 100% forecast that turns out wrong has infinite log loss, so stated probabilities must lie strictly between 0 and 1 (for example 0.01 or 0.99)'],
    [5, 'outcome "maybe" is not one of 1, 0, true, false, yes, no'],
    [6, 'has 1 cell but the header has 2'],
  ]);
});

test('the CLI prints the result, and a structured error with exit code 1', () => {
  const cli = here('../cli.mjs');
  const ok = spawnSync(process.execPath, [cli], { input: JSON.stringify({ table: exampleCsv, simulations: 500, plotWorlds: 2 }) });
  assert.equal(ok.status, 0, ok.stderr.toString());
  assert.deepEqual(JSON.parse(ok.stdout.toString()), submit({ table: exampleCsv, simulations: 500, plotWorlds: 2 }));

  const bad = spawnSync(process.execPath, [cli, '-'], { input: '{"predictions": [{"probability": 1, "outcome": true}]}' });
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stderr.toString()).error.issues[0].path, 'predictions[0].probability');
});
