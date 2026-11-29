import test from 'node:test';
import assert from 'node:assert/strict';
import { createPopulationSearch } from '../optimizer/populationSearch.js';
import { optimizePalette } from '../optimizer/optimizePalette.js';
import { createRandom } from '../core/random.js';
import { prepareData } from '../optimizer/objective.js';
import { normalizeWithRange, isInGamut } from '../core/colorSpaces.js';
import { normSatisfiesHardConstraints } from '../core/hardConstraints.js';

test('differential evolution improves a multimodal population within its evaluation cap', async () => {
  const random = createRandom(731);
  const fn = p => p.reduce((s, x) => s + x * x - 10 * Math.cos(2 * Math.PI * x) + 10, 0);
  const members = Array.from({ length: 16 }, () => { const x = [random() * 10 - 5, random() * 10 - 5]; return { x, fx: fn(x) }; });
  const initial = Math.min(...members.map(m => m.fx));
  const population = createPopulationSearch(members, random);
  let calls = 0;
  const result = await population.advance(p => { calls++; return fn(p); }, 1200);
  assert.equal(calls, 1200);
  assert.equal(result.evaluations, calls);
  assert.ok(result.fx < initial / 10);
  assert.equal(result.fx, fn(result.x));
  const cancelled = await population.advance(fn, 100, () => true);
  assert.equal(cancelled.evaluations, 0);
  assert.equal(cancelled.cancelled, true);
});

const base = { colorSpace: 'oklab', gamutPreset: 'srgb', clipToGamutOpt: true, cvdModel: 'machado2009',
  nColsToAdd: 3, colorblindSafe: true, colorblindWeights: { none: 0.25, deutan: 0.25, protan: 0.25, tritan: 0.25 },
  constraintTopology: 'contiguous', constraintMode: { l: 'hard', a: 'hard', b: 'hard' }, constrain: true,
  widths: [0.65, 0, 0], nOptimRuns: 8, nmIterations: 500, maxEvaluationsPerRun: 200, seed: 313 };

for (const searchStrategy of ['hybrid', 'population']) {
  test(`${searchStrategy}: deterministic, feasible, and within the evaluation cap`, async () => {
    const config = { ...base, searchStrategy };
    const events = [];
    const run = () => optimizePalette(['#4477AA', '#CC6677'], config, { onVerbose: e => { if (e.stage === 'end') events.push(e); } });
    const first = await run();
    assert.equal(events.length, config.nOptimRuns);
    assert.ok(first.evaluations <= config.nOptimRuns * config.maxEvaluationsPerRun);
    assert.equal(first.evaluations, events.reduce((n, e) => n + e.evaluations, 0));
    assert.deepEqual(await run(), first);
    const prep = prepareData(['#4477AA', '#CC6677'], config.colorSpace, config);
    first.newRaw.forEach((raw, i) => {
      assert.ok(isInGamut(raw, config.colorSpace, config.gamutPreset));
      const norm = normalizeWithRange(raw, prep.ranges, config.colorSpace);
      for (const sets of prep.constraintContext.rowConstraintSets[i]) assert.ok(normSatisfiesHardConstraints(norm, sets, sets.topology));
    });
  });
}

test('omitting the strategy uses Hybrid and cancelling retains the last completed checkpoint', async () => {
  const run = searchStrategy => {
    let cancelled = false;
    return optimizePalette(['#4477AA'], { ...base, searchStrategy }, {
      shouldStop: () => cancelled, onProgress: () => { cancelled = true; },
    });
  };
  const result = await run(undefined);
  assert.deepEqual(result, await run('hybrid'));
  assert.equal(result.cancelled, true);
  assert.ok(Number.isFinite(result.value));
});


test('population search rejects a cap too small for its exploration and the local simplex', async () => {
  await assert.rejects(optimizePalette(['#4477AA'], { ...base, searchStrategy: 'population', maxEvaluationsPerRun: 12 }),
    /must cover the population's exploration and the local simplex/);
});
