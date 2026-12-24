import { test } from 'node:test';
import assert from 'node:assert/strict';
import { models } from '../sum-to-zero/evidence.js';

/** @param {number} a @param {number} b */
const near = (a, b, tolerance = 1e-10) => assert.ok(Math.abs(a - b) < tolerance, a + ' versus ' + b);

test('Table S7 distinguishes signed power, table mean FDP and pooled errors', () => {
  const ten = models.power.run({ target: 'ten', method: 'Mixture EB' });
  const five = models.power.run({ target: 'five', method: 'Mixture EB' });
  assert.equal(ten.rows.length, 7);
  for (const [i, row] of ten.rows.entries()) {
    const { weak, strong, errors, calls } = row.counts;
    assert.equal(weak + strong + errors, calls);
    near((weak + strong) / 16, row.power, 0.051);
    assert.equal(five.rows[i].counts, null);
    assert.ok(five.rows[i].power <= row.power);
  }
  const { meanFDP, counts } = ten.rows[ten.selected];
  assert.equal(meanFDP, 5.8);
  near(100 * counts.errors / counts.calls, 79.7, 0.05);
});

test('alternating cubes preserve every margin and use the five-count scale at both densities', () => {
  for (const pattern of /** @type {const} */ (['sparse', 'dense'])) {
    const example = models.signals.run({ pattern, counts: 'two' });
    const { slices, active, reference } = example;
    near(reference.delta, 0.42994, 0.000005);
    near(reference.min, 0.19660, 0.000005);
    near(reference.max, 0.99441, 0.000005);
    assert.equal(slices.flat(2).filter(Boolean).length, active);
    assert.deepEqual(models.signals.run({ pattern, counts: 'many' }).slices, slices);
    for (const slice of slices) {
      for (const row of slice) near(row.reduce((a,b) => a+b), 0);
      for (let j = 0; j < 8; j++) near(slice.reduce((s,row) => s+row[j], 0), 0);
    }
    for (let i = 0; i < 6; i++) for (let j = 0; j < 8; j++) {
      near(slices.reduce((s, slice) => s+slice[i][j], 0), 0);
    }
  }
});

test('changing the loss changes B’s ranking and the mean budget can admit one risk above budget', () => {
  /** @param {number} threshold */
  const risk = threshold => models.calls.run({ threshold, budget: 10 });
  assert.equal(risk(0).ranked[2].cell, 'B');
  const practical = risk(0.5);
  assert.equal(practical.ranked.at(-1)?.cell, 'B');
  assert.equal(practical.count, 3);
  assert.ok(practical.ranked[2].risk > 0.1 && practical.ranked[3].average > 0.1);
  near(practical.expectedFDP, 0.0617933, 1e-6);
  assert.equal(risk(1.5).count, 0);
});

test('profile fit preserves row and column totals and realizes the log odds restriction', () => {
  for (const count of [0, 19, 35]) {
    const fit = models.screening.run({ count, target: 0 });
    for (const { b, fitted: [w,x,y,z] } of fit.curve) {
      near(w + x, count + 7);
      near(w + y, count + 6);
      near(y + z, 14);
      near(Math.log(w*z/(x*y))/4, b);
    }
    near(fit.profile.fitted[0], (count+7)*(count+6)/(count+21));
    near(models.screening.run({count, target: fit.estimate}).profile.deviance, 0);
  }
});

test('Table S8 selection affects numerators and denominators differently', () => {
  /** @param {'before'|'own'|'common'} selection */
  const get = selection => models.coverage.run({selection}).rows;
  near(get('before')[0].rate, 496/800);
  near(get('own')[0].rate, 496/740);
  assert.ok(get('common').every(row => row.total === 477));
});

test('predicting a new lab adds variance, while repeats within one line reduce shrinkage', () => {
  const lab = models.laboratory.run({difference: 1, labs: 4, population: 0.5, heterogeneity: 1});
  near(lab.mean, 0.5);
  near(lab.populationMean.sd ** 2, 0.125);
  near(lab.newLab.sd ** 2, 1.125);
  const lines = models.prism.run({replicates: 4, between: 1, noise: 1});
  near(lines.weight, 0.8);
  near(lines.pooled[0], 0.8 * lines.raw[0] + 0.2 * lines.mean);
});

test('a shared income shift cancels conditionally, and common weights preserve the gradient difference', () => {
  /** @param {number} shift */
  const low = shift => models.shed.run({shift, interaction: 1, respondents: 25});
  assert.notEqual(low(2).groups[0].joint[0], low(0).groups[0].joint[0]);
  near(low(2).gap, low(0).gap);
  near(models.nhanes.run({older: 20, change: 0}).contrast, 0);
  near(models.nhanes.run({older: 60, change: 0}).contrast, -2);
});
