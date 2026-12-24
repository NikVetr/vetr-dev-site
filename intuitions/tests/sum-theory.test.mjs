import test from 'node:test';
import assert from 'node:assert/strict';
import { models, tailWeight } from '../sum-to-zero/theory.js';

/**
 * @template {keyof typeof models} K
 * @overload
 * @param {K} id
 * @param {Partial<Parameters<typeof models[K]['run']>[0]>} [overrides]
 * @returns {ReturnType<typeof models[K]['run']>}
 */
/** @param {keyof typeof models} id @param {Record<string, number | string>} [overrides] */
function run(id, overrides = {}) {
  const { controls, run } = /** @type {import('../sum-to-zero/lesson.js').Model} */ (models[id]);
  const defaults = Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control.value]));
  return run({ ...defaults, ...overrides });
}

/** @param {number} actual @param {number} expected */
function close(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} differs from ${expected}`);
}

/** @param {number[]} values */
const sum = values => values.reduce((a, b) => a + b, 0);

test('double centering reconstructs each site and treatment and preserves four-corner changes', () => {
  for (const cell of Object.keys(models.margins.controls.cell.options)) {
    for (const pattern of ['single', 'balanced']) {
      const r = run('margins', { cell, change: -7, pattern });
      close(r.cells[r.row][r.column], -7);
      close(r.interaction[r.row][r.column], pattern === 'single' ? -7 / 3 : -7);
      for (const [i, row] of r.interaction.entries()) {
        close(sum(row), 0);
        for (const [j, v] of row.entries()) {
          close(r.grand + r.rows[i] + r.columns[j] + v, r.cells[i][j]);
          close(sum(r.interaction.map(row => row[j])), 0);
          if (pattern === 'balanced') close(v, r.cells[i][j]);
        }
      }
    }
  }
});

test('a sixth setting inherits only the population part of the row contrast', () => {
  const r = run('row-split');
  close(r.mean, 0.684, 0.0005);
  close(r.variance, 0.189, 0.0005);
  close(r.row + r.interaction, 1.3);
  close(r.predictiveVariance, r.variance + 1.8);
});

test('Table S1 accounts for every dimension, variance and simultaneous correction', () => {
  let grid = 0, population = 0;
  for (const [block, variance] of Object.entries({ mean: 60, 1: 20, 2: 15, 3: 12, 12: 5, 13: 4, 23: 3, 123: 1 })) {
    const { dimensions, contributions, covariance, omega } = run('tensor', { block });
    close(omega, variance);
    grid += dimensions;
    population += dimensions * contributions.length;
    close(sum(contributions.map(t => t.value)), 2);
    covariance.forEach(row => close(sum(row), 0));
  }
  assert.equal(grid, 24);
  assert.equal(population, 60);
  const r = run('tensor');
  close(r.contributions[0].share + r.contributions[2].share, 15 / 20);
  close(r.covariance[0][1], -12 * 4 / 20);
  const changed = run('tensor', { interaction: 6, draw: 42, q: -4 });
  close(sum(changed.contributions.map(t => t.sourceCoordinate * Math.sqrt(t.copies))), -4);
  close(changed.omega, 25);
});

test('a common shift cancels, but setting it to zero can change the contrast prior', () => {
  const r = run('softmax-shift');
  close(r.probability, run('softmax-shift', { shift: -2 }).probability);
  close(r.conditionalMean, 0.55);
  close(r.conditionalVariance, 1.5);
  const equal = run('softmax-shift', { first: 1 });
  close(equal.conditionalVariance, equal.variance);
});

test('Figure 1d compares a bound and an exact condition number', () => {
  const r = run('conditioning');
  close(r.popBound, 5455, 0.5);
  close(r.s2zCondition, 1.021, 0.0005);
  close(r.logInterceptSdInfo, 2 * (81 / 124.75) ** 2);
});

test('the omitted radius depends on the fitted slice except under a Normal law', () => {
  const sphere = run('elliptical', { law: 'sphere', fitted: 0.6 });
  close(Math.hypot(...sphere.residual), 0.8);
  close(run('elliptical', { fitted: 0.6 }).radius ** 2, 0.32);
  close(run('elliptical', { law: 'gaussian', fitted: 0.99 }).radius90 ** 2, 2 * Math.log(10));
});

test('cell density ratio in Figure 2 is invariant to a rotation of the coordinates', () => {
  const r = run('sparse-cells'), rotated = run('sparse-cells', { rotation: 45 });
  close(r.densityRatio, 121.5, 0.05);
  close(r.densityRatio, rotated.densityRatio);
  close(r.coefficientRatio * rotated.coefficientRatio, 1);
  close(run('sparse-cells', { angle: 45 }).densityRatio, 1);
});

test('the population completion is invertible and preserves every logit difference', () => {
  const { recovered, logits, populationLogits } = run('completion');
  close(recovered.contrast, 1.4);
  close(recovered.h, 1.3);
  close(recovered.shift, -0.6);
  logits.forEach((value, i) => close(populationLogits[i] - value, -0.6 * 0.9 / 2));
});

test('zero counts leave a nonzero second-moment integrand per log unit', () => {
  close(tailWeight(1e10, 0, 1), 8, 1e-7);
  close(tailWeight(100, 1, 1), 0);
  const { logistic } = run('independent-cells');
  close(2 * (Math.sqrt((1 + Math.exp(-logistic)) / 2) - 1), 16);
});

test('the cofactor determinant agrees with direct group scaling', () => {
  for (const n of [1, 12, 48]) {
    const { groupMatrix: [[a, b], [c, d]], groupJacobian, multipliers, rawSd } = run('partial-scaling', { n });
    close(a * d - b * c, groupJacobian);
    assert.equal(Math.abs(c) < 1e-10, n === 12);
    rawSd.forEach((sd, i) => close(sd * multipliers[i], 0.4));
  }
});
