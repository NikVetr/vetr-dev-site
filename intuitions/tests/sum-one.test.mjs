import test from 'node:test';
import assert from 'node:assert/strict';
import { addScaled, dot, matVec } from '../lib/linalg.js';
import { models } from '../sum-to-zero/one.js';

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
  const p = { prior: 0.6, groups: 7, theta: 1.4, z: -1.1 };
  const r = models.recover.run(p);
  const variance = 1 / (1 / p.prior ** 2 + p.groups / r.tau ** 2);
  close(r.conditionalSD ** 2, variance);
  close(r.conditionalMean, p.theta * variance / p.prior ** 2);
  close(r.alpha + r.shift, p.theta);
  close(r.newGroupVariance, variance + r.tau ** 2);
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
