import test from 'node:test';
import assert from 'node:assert/strict';
import { addScaled, dot, matVec } from '../lib/linalg.js';
import { models, schoolCheck } from '../sum-to-zero/one.js';

/** @param {number} actual @param {number} expected */
function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10, actual + ' differs from ' + expected);
}

/** @param {number[]} values */
const sum = values => values.reduce((a, b) => a + b, 0);

test('each school mean survives a shift and the pupil mean changes with enrollment', () => {
  const equal = models.sweep.run({ pupils: 10, shift: 0 });
  const r = models.sweep.run({ pupils: 100, shift: -12 });
  close(sum(r.contrasts), 0);
  close(r.theta, equal.pupilMean);
  assert.ok(r.pupilMean > r.theta);
  r.scores.forEach((value, i) => {
    close(r.alpha + r.effects[i], value);
    close(r.theta + r.contrasts[i], value);
  });
});

test('replication stiffens the POP ridge but leaves measured directions comparably scaled', () => {
  const start = models.ridge.run({ pupils: 1, steps: 1 });
  const end = models.ridge.run({ pupils: 200, steps: 40 });
  // Moving along (1,-1) costs only prior precision. In the orthogonal
  // direction another 199 pupils per school add 4 * 199 * 5 / 144.
  const along = [1, -1], across = [1, 1];
  for (const { pop } of [start, end]) {
    close(dot(along, matVec(pop.precision, along)), 1 / 16 + 5 / 36);
  }
  close(dot(across, matVec(end.pop.precision, across))
    - dot(across, matVec(start.pop.precision, across)), 4 * 199 * 5 / 144);
  close(end.pop.frequencyRatio, 11.793097486845113);
  assert.equal(Math.round(end.pop.quarterSteps), 25);
  assert.equal(Math.round(end.s2z.quarterSteps), 2);
  assert.ok(end.s2z.frequencyRatio < 1.01);
  for (const t of [end.pop, end.s2z]) {
    const P = t.precision;
    close(t.fast * t.slow, P[0][0] * P[1][1] - P[0][1] ** 2);
    close(t.h * Math.sqrt(t.fast), 0.75);
    assert.equal(t.points.length, 41);
    close(t.points[1][0], 1.5 * t.h);
    close(t.points[1][1], -0.45 * t.h);
    // Eliminate momentum to check the position recurrence independently.
    for (let k = 1; k < t.points.length - 1; k++) {
      const acceleration = matVec(P, t.points[k]);
      acceleration.forEach((a, i) => close(
        t.points[k + 1][i] - 2 * t.points[k][i] + t.points[k - 1][i], -(t.h ** 2) * a));
    }
  }
});

test('orthonormal bases agree on projected covariance and all margins vanish', () => {
  for (const basis of ['helmert', 'reflection', 'negative']) {
    const params = { basis, groups: 5, law: 'student' };
    const v = models.contrasts.run({ ...params, shape: 'vector' });
    const t = models.contrasts.run({ ...params, shape: 'tensor' });
    const cells = t.interaction;
    assert.ok(cells);
    cells.forEach(row => close(sum(row), 0));
    cells[0].forEach((_, j) => close(sum(cells.map(row => row[j])), 0));
    if (basis === 'negative') close(v.covariance[4][4], 8);
    else {
      v.covariance.forEach((row, i) => row.forEach((x, j) => close(x, i === j ? 1.6 : -0.4)));
      close(t.covariance[0][0], 2 / 15);
      close(t.covariance[4][2], 16 / 15);
    }
  }
});

test('Gaussian recovery agrees with completing the square and predicts a fresh group', () => {
  const p = { prior: 0.6, groups: 7, tau: 2, theta: 1.4, z: -1.1 };
  const r = models.recover.run(p);
  const variance = 1 / (1 / p.prior ** 2 + p.groups / r.tau ** 2);
  close(r.conditionalSD ** 2, variance);
  close(r.conditionalMean, p.theta * variance / p.prior ** 2);
  close(r.alpha + r.shift, p.theta);
  close(r.newGroupVariance, variance + r.tau ** 2);
});

test('direct and recovered school posteriors agree, including uncertainty within a draw', () => {
  for (const groups of [2, 5, 50]) for (const pupils of [1, 10, 200]) {
    for (const prior of [0.5, 12]) for (const tau of [0.5, 12]) {
      const r = models['school-fit'].run({ groups, pupils, prior, tau });
      const precision = groups / (tau ** 2 + 144 / pupils);
      const variance = 1 / (1 / prior ** 2 + precision);
      close(r.direct.mean, variance * (70 / prior ** 2 + 73 * precision));
      close(r.direct.variance, variance);
      close(r.recovered.mean, r.direct.mean);
      close(r.recovered.variance, variance);
      close(r.prediction.school, variance + tau ** 2);
      close(r.prediction.pupil, variance + tau ** 2 + 144);
      close(r.prediction.exact.variance, r.conditional);
      close(r.recovered.variance - r.plugIn.variance, 1 / (1 / prior ** 2 + groups / tau ** 2));
    }
  }
});

test('with exact school means the next school still has its own independent effect', () => {
  const { prediction: { exact } } = models['school-fit'].run({ groups: 5, pupils: 10, prior: 4, tau: 6, view: 'school' });
  close(exact.mean, 70 + 3 * 16 / 23.2);
  close(exact.school, 16 * 7.2 / 23.2 + 36);
  close(exact.pupil, exact.school + 144);
});

test('the same five scores check the scale without using the population prior', () => {
  const exact = schoolCheck(0, 4, 6);
  const noisy = schoolCheck(14.4, 4, 6);
  close(exact.ss, 494);
  close(exact.tail, 0.00823647224842228);
  close(noisy.tail, 0.04390589032889765);
  close(noisy.tail, schoolCheck(14.4, 12, 6).tail);
  // Independent numerical integration of the predictive mixture.
  assert.deepEqual([exact.lower, exact.upper, noisy.lower, noisy.upper].map(x => x.toFixed(1)),
    ['46.4', '95.5', '47.7', '94.2']);
  const alternative = schoolCheck(14.4, 4, 10);
  assert.ok(noisy.tail < alternative.tail);
  close(noisy.lower, alternative.lower);
  close(noisy.upper, alternative.upper);
  const fit = models['school-fit'].run({ groups: 5, pupils: 10, prior: 4, tau: 6 });
  assert.ok(fit.reused.variance < fit.fitted.variance);
  const recovered = models.recover.run({ groups: 5, prior: 4, tau: 6, theta: 3, z: 0 });
  close(70 + recovered.alpha, fit.prediction.exact.mean);
  close(recovered.newGroupVariance, fit.prediction.exact.school);
});

test('the empirical comparison samples one common shift per fitted mean', () => {
  const fit = models['school-fit'].run({ groups: 5, pupils: 10, tau: 6, prior: 4, view: 'draws' });
  assert.equal(fit.samples.length, 2000);
  fit.samples.forEach(s => close(s.shift + s.recovered, s.theta));
  for (const key of /** @type {const} */ (['pop', 'recovered'])) {
    const mean = sum(fit.samples.map(s => s[key])) / fit.samples.length;
    const variance = sum(fit.samples.map(s => (s[key] - mean) ** 2)) / (fit.samples.length - 1);
    assert.ok(Math.abs(mean - fit.direct.mean) < 4 * Math.sqrt(fit.direct.variance / fit.samples.length));
    assert.ok(Math.abs(variance / fit.direct.variance - 1) < 4 * Math.sqrt(2 / (fit.samples.length - 1)));
  }
});

test('Matheron correction matches both centered design columns and conditional precision', () => {
  const p = { xbar: 1.6, rho: -0.7, theta: -1, innovation: 0.3 };
  const r = models.together.run(p);
  const recovered = addScaled(r.beta, matVec(r.H, r.means));
  recovered.forEach((x, i) => close(x, r.target[i]));
  const x = 4;
  close(dot([1, x - p.xbar], recovered), dot([1, x - p.xbar], r.beta) + dot([1, 1, x], r.means));

  // Independently construct the precision S⁻¹ + HᵀH from the original priors.
  const d = 1 / (1 - p.rho ** 2);
  const precision = [[1, 0, 0], [0, d, -p.rho * d], [0, -p.rho * d, d]];
  precision.forEach((row, i) => {
    const column = r.H.map(h => h[i]);
    const full = addScaled(addScaled(row, r.H[0], column[0]), r.H[1], column[1]);
    close(dot(full, r.conditionalMean), dot(column, r.target));
    r.covariance.forEach((c, j) => close(dot(full, c), Number(i === j)));
  });
});

test('unequal scales couple contrasts to the shift and homogeneous Louis information simplifies', () => {
  const p = { prior: 2, precision: 1, contrast: -1.2 };
  const a = models.scales.run(p);
  const b = models.scales.run({ ...p, contrast: 0.8 });
  const c = models.scales.run({ ...p, precision: 4 });
  close(a.conditionalMean, b.conditionalMean);
  assert.ok(c.conditionalMean > a.conditionalMean);
  close(sum(a.fisher.flat()), 4 + 2 / (3 * p.prior ** 2 + 1) ** 2);
});

test('the gap is a nonnegative square even when the tight prior reverses the correlation comparison', () => {
  const r = models.information.run({ first: 1, second: 0, prior: 0.1, tau: 1 });
  close(r.gap, 1 / 6);
  close(r.conventionalR2, 1 / 202);
  close(r.sweptR2, 51 / 453);
  for (const [first, second] of [[3, 3], [1, 18], [0, 0]]) {
    const q = 4;
    const { gap } = models.information.run({ first, second, prior: 1, tau: 0.5 });
    close(gap, ((first + second) * q + 2 * first * second) ** 2 /
      ((first + q) * (second + q) * (first + second + 2 * q)));
  }
});

test('partial centering inverts exactly and uses the restricted determinant', () => {
  const { Q } = models.contrasts.run({ basis: 'helmert', groups: 3, shape: 'vector', law: 'gaussian' });
  for (const mode of ['physical', 'unit', 'mixed']) {
    const tau = 0.4;
    const r = models.centering.run({ mode, tau, weak: 0.1, strong: 9 });
    close(sum(r.contrasts), 0);
    const adjust = dot(r.d, r.contrasts) / sum(r.d);
    r.d.forEach((d, i) => close(d * (r.contrasts[i] - adjust) / tau, r.raw[i]));
    const [x, y] = [0, 1].map(j => Q.map((row, i) => row[j] * Math.sqrt(tau / r.d[i])));
    close(Math.exp(r.logJacobian), dot(x, x) * dot(y, y) - dot(x, y) ** 2);
    if (mode === 'physical') close(r.logScale, -2 * Math.log(tau));
    if (mode === 'unit') close(r.logPrior, -dot(r.raw, r.raw) / 2);
  }
});
