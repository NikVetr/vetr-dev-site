import test from 'node:test';
import assert from 'node:assert/strict';
import { submit, IntuitionsError } from '../api.js';
import { models } from '../sum-to-zero/compute.js';
import { rankTail, models as computations } from '../sum-to-zero/computing.js';
import { lessons as one } from '../sum-to-zero/one-lessons.js';
import { lessons as theory } from '../sum-to-zero/theory-lessons.js';
import { lessons as computing } from '../sum-to-zero/computing-lessons.js';
import { lessons as evidence } from '../sum-to-zero/evidence-lessons.js';

const entry = 'sum-to-zero';
/**
 * @template {keyof typeof computations} K
 * @param {K} lesson @param {object} [options]
 */
function run(lesson, options = {}) {
  const { result } = submit({ entry, params: { lesson, ...options } });
  return /** @type {ReturnType<typeof computations[K]['run']>} */ (result);
}
/** @param {number} x @param {number} y */
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-10, x + ' ≠ ' + y);

test('every lesson, example and control endpoint returns valid JSON and a labeled figure', () => {
  const lessons = [...one, ...theory, ...computing, ...evidence];
  assert.deepEqual(lessons.map(l => l.id), Object.keys(models));
  assert.equal(lessons.length, 36);
  for (const lesson of lessons) {
    const { scenes, prediction } = lesson;
    assert.ok(scenes.length >= 2 && scenes.every(s => s.label && s.note), lesson.id);
    assert.equal(new Set(scenes.map(s => s.label)).size, scenes.length);
    assert.deepEqual(scenes[0].params, {});
    assert.ok(prediction.hint && prediction.options.length >= 2 && prediction.options[prediction.correct], lesson.id);
    const cases = scenes.map(s => s.params);
    for (const [key, spec] of Object.entries(models[lesson.id].controls)) {
      for (const value of 'options' in spec ? Object.keys(spec.options) : [spec.min, spec.max]) cases.push({ [key]: value });
    }
    for (const options of cases) {
      const { params, result } = submit({ entry, params: { lesson: lesson.id, ...options } });
      const json = JSON.stringify(result, (key, value) => {
        if (typeof value === 'number') assert.ok(Number.isFinite(value), lesson.id + '.' + key);
        return value;
      });
      assert.equal(JSON.stringify(submit({ entry, params }).result), json);
      const fig = lesson.figure(params, result);
      assert.match(fig, /role="img" aria-label="[^"]+"/);
      if (lesson.sum) {
        const [[, x], [, y], [, total]] = lesson.sum(params, result);
        close(x + y, total);
      }
      if (scenes.some(s => s.params === options)) {
        const hint = typeof lesson.gesture === 'function' ? lesson.gesture(params, result) : lesson.gesture;
        assert.ok(hint, lesson.id);
        assert.match(fig, /data-(drag|pick)=/, lesson.id);
      }
      for (const brief of [false, true]) {
        assert.doesNotMatch(fig + lesson.caption(params, result, brief), /NaN|undefined|Infinity/, lesson.id);
      }
    }
    assert.ok(lesson.brief.length > 0 && lesson.brief.length < lesson.body.length, lesson.id);
    for (const text of [lesson.body, lesson.brief]) {
      for (const [, link] of text.matchAll(/href="#([^"]+)"/g)) assert.ok(Object.hasOwn(models, link), link);
    }
  }
});

test('lesson controls reject unknown names, inappropriate fields, ranges and coercion', () => {
  for (const params of [{ lesson: '__proto__' }, { lesson: 'sweep', variance: 3 }, { pupils: 1.5 },
    { shift: '2' }, { lesson: 'metric', n: 0 }, { lesson: 'ranks', sampler: 'broken' }]) {
    assert.throws(() => submit({ entry, params }), IntuitionsError);
  }
  assert.deepEqual(submit({ entry }).params, { lesson: 'sweep', shift: 7, pupils: 40 });
});

test('the joint reconstruction preserves the fitted sum while the independent sampler does not', () => {
  const joint = run('check-draw'), wrong = run('check-draw', { mode: 'separate' });
  for (const [a, b] of joint.points) close(a + b, 1);
  close(joint.covariance, -0.5);
  close(wrong.sumSD, 1);
  assert.ok(wrong.points.some(([a, b]) => Math.abs(a + b - 1) > 1));
});

test('first-crossing rank recursion agrees with enumeration for small discrete samples', () => {
  // Three uniform ranks in three bins. Compare with every ordered sample.
  const mass = new Map();
  for (let i = 0; i < 27; i++) {
    const bins = [0, 0, 0];
    for (const place of [1, 3, 9]) bins[Math.floor(i / place) % 3]++;
    const d = Math.max(Math.abs(bins[0] - 1), Math.abs(bins[0] + bins[1] - 2)) / 3;
    mass.set(bins, d);
  }
  for (const [bins, d] of mass) {
    const r = rankTail(bins);
    close(r.distance, d);
    close(r.probability, [...mass.values()].filter(v => v >= d).length / 27);
  }
  const ignored = run('ranks', { sampler: 'prior', statistic: 'likelihood' });
  assert.ok(ignored.distance > 0.3);
  assert.ok(ignored.probability > 0 && ignored.probability < 1e-10);
});

test('increasing MCSE can hide a discrepancy and fail precision', () => {
  const small = run('agreement'), big = run('agreement', { recovered: 0.1 });
  assert.ok(!small.inside && small.precise);
  assert.ok(big.inside && !big.precise);
  close(big.se, Math.sqrt(0.0101));
});

test('selection uses cumulative time and rates charge the chosen denominator', () => {
  const a = run('retries'), b = run('retries', { clock: 'cumulative' });
  close(a.ratio, (800 / 4) / (670 / 7));
  close(b.ratio, (800 / 4) / (670 / 10));
  assert.ok(run('retries', { checks: 'full' }).winners.every(w => w.choice === 'Partial'));
  const all = run('benchmarks').rows[3];
  assert.deepEqual([all.both, all.total, all.ratePairs, all.ratio], [1388, 1400, 1188, 4.39]);
});

test('the survey comparison requires a qualifying pair before it can report a rate', () => {
  for (const unit of ['time', 'work']) {
    const { rows } = run('benchmarks', { design: 'applications', unit });
    assert.deepEqual(rows.map(row => row.ratePairs), [3, 2, 2, 0]);
    assert.deepEqual(rows.map(row => row.ratio), unit === 'time'
      ? [10.01, 5.74, 55.76, null] : [3.57, 2.86, 68.42, null]);
    assert.equal(rows[3].sOnly, 5);
    assert.equal(rows[3].total, 5);
  }
});

test('fresh noise, exact metrics and orthogonal grids have the expected limits', () => {
  close(run('refresh', { share: 0 }).inflation, 1);
  close(run('refresh', { rho: 0.8, share: 1 }).inflation, 9);
  close(run('metric', { fraction: 1 }).frequencyRatio, 1);
  close(run('metric', { n: 12, fraction: 0 }).frequencyRatio, 5);
  const rotated = run('integrate', { n: 1, m: 4 });
  close(rotated.rotated[0][1], 0.375);
  assert.equal(rotated.contrastWeight, null);
  close(run('integrate', { tau: 0 }).contrastWeight, 0);
});
