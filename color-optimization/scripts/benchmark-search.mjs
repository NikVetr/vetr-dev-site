// Paired search-quality comparison; use an output path outside the repository.
// node scripts/benchmark-search.mjs OUT.json [FIRST_SEED] [WALL_MS] [--seeds=20] [--budget=cap|ui]
//   [--runs=N] [--cases=extension,empty,...] [--baseline=ARCHIVED_COLOR_OPTIMIZATION_DIR]
// --budget=cap gives every restart the same evaluation cap; --budget=ui uses the app's default
// restart and iteration limits without a cap. --baseline times Classic and Hybrid from an archived
// application and first checks that the current code reproduces them exactly.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { optimizePalette } from '../optimizer/optimizePalette.js';
import { prepareData } from '../optimizer/objective.js';
import { isInGamut, normalizeWithRange } from '../core/colorSpaces.js';
import { normSatisfiesHardConstraints } from '../core/hardConstraints.js';
import { coordsFromHexForDistanceMetric, distanceBetweenCoords } from '../core/distance.js';

const [out = '/tmp/color-search-benchmark.json', firstSeedArg = '101', wallArg = '0'] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const flags = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => a.slice(2).split('=')));
const firstSeed = Number(firstSeedArg);
const wallMs = Number(wallArg);
const seedCount = Number(flags.seeds || 20);
const budget = flags.budget || 'cap';
assert.ok(Number.isInteger(firstSeed) && firstSeed >= 0);
assert.ok(Number.isFinite(wallMs) && wallMs >= 0);
assert.ok(Number.isInteger(seedCount) && seedCount > 0);
assert.ok(['cap', 'ui'].includes(budget), `Unknown budget: ${budget}`);

const limits = budget === 'cap'
  ? { nOptimRuns: 8, nmIterations: 1000, maxEvaluationsPerRun: 500 }
  : { nOptimRuns: 100, nmIterations: 260 };
if (flags.runs) limits.nOptimRuns = Number(flags.runs);
const base = { colorSpace: 'oklab', gamutPreset: 'srgb', clipToGamutOpt: true,
  cvdModel: 'machado2009', distanceMetric: 'de2000', meanType: 'harmonic', nColsToAdd: 3,
  ...limits, trajectorySteps: 2,
  constrain: true, constraintTopology: 'contiguous', constraintMode: { l: 'hard', a: 'hard', b: 'hard' },
  widths: [0.65, 0, 0], colorblindSafe: true,
  colorblindWeights: { none: 0.25, deutan: 0.25, protan: 0.25, tritan: 0.25 } };
const allCases = [
  ['extension', ['#4477AA', '#CC6677'], {}],
  ['empty', [], { nColsToAdd: 4 }],
  ['soft', ['#4477AA', '#CC6677'], { widths: [0.65, 0.25, 0.25], constraintMode: { l: 'soft', a: 'soft', b: 'soft' } }],
  ['tweak', ['#4477AA', '#CC6677'], { tweakInputIndices: [0], nColsToAdd: 2,
    constraintTopology: 'discontiguous', perInputWidths: { l: [0.85, 0], a: [0.85, 0], b: [0.85, 0] },
    perInputModes: ['soft', 'hard'], globalConstraintExcludeInputIndices: [0] }],
  ['disconnected', [], { constraintTopology: 'custom', widths: [0.85, 0.8, 0.8],
    customConstraintPoints: [{ l: 0.55, a: 0.1, b: 0.05 }, { l: 0.7, a: -0.08, b: 0.08 }] }],
  ['polar', ['#4477AA', '#CC6677'], { colorSpace: 'oklch', constraintMode: { l: 'hard', c: 'hard', h: 'hard' }, distanceMetric: 'cam16ucs' }],
  // Every channel hard-limited to a narrow box around the inputs.
  ['narrow-channels', ['#4477AA', '#CC6677'], { widths: [0.88, 0.82, 0.9] }],
  // Lightness nearly fixed while chroma and hue are free.
  ['fixed-lightness', ['#4477AA', '#CC6677'], { colorSpace: 'oklch', widths: [0.9, 0, 0],
    constraintMode: { l: 'hard', c: 'hard', h: 'hard' } }],
  ['large', ['#4477AA', '#EE6677', '#228833', '#CCBB44', '#66CCEE', '#AA3377'], { nColsToAdd: 6 }],
];
const cases = flags.cases ? flags.cases.split(',').map(name => {
  const found = allCases.find(c => c[0] === name);
  assert.ok(found, `Unknown case: ${name}`);
  return found;
}) : allCases;

const baseline = flags.baseline
  ? (await import(pathToFileURL(resolve(flags.baseline, 'optimizer/optimizePalette.js')).href)).optimizePalette
  : null;
const solvers = { current: optimizePalette, baseline };
// [source, searchStrategy]; an archived baseline predates population search.
const variants = [
  [baseline ? 'baseline' : 'current', 'random'],
  [baseline ? 'baseline' : 'current', 'hybrid'],
  ['current', 'population'],
];

if (baseline) {
  for (const [name, palette, overrides] of cases) for (const seed of [firstSeed, firstSeed + 1]) {
    for (const searchStrategy of ['random', 'hybrid']) {
      const config = { ...base, ...overrides, seed, searchStrategy, nOptimRuns: Math.min(base.nOptimRuns, 8) };
      const [old, now] = [await baseline(palette, config), await optimizePalette(palette, config)];
      for (const key of ['value', 'newHex', 'evaluations']) assert.deepEqual(now[key], old[key], `${name} ${searchStrategy} ${seed} ${key}`);
    }
  }
  console.log('current Classic and Hybrid reproduce the baseline exactly');
}

const rows = [];
for (const [name, palette, overrides] of cases) {
  for (let seed = firstSeed; seed < firstSeed + seedCount; seed++) {
    // Alternate ordering to reduce systematic warm-up bias.
    for (const [source, searchStrategy] of seed % 2 ? variants : variants.slice().reverse()) {
      const config = { ...base, ...overrides, seed, searchStrategy };
      if (wallMs) config.nOptimRuns = 1000;
      const prep = prepareData(palette, config.colorSpace, config);
      const stops = [];
      // Best completed score after each restart: [cumulative evaluations, elapsed ms, score].
      const curve = [];
      let spent = 0, bestScore = -Infinity;
      const started = performance.now();
      const best = await solvers[source](palette, config, {
        shouldStop: () => wallMs > 0 && performance.now() - started >= wallMs,
        onVerbose: (event) => {
          if (event.stage !== 'end') return;
          stops.push(event.reason);
          spent += event.evaluations;
          bestScore = Math.max(bestScore, event.score);
          curve.push([spent, performance.now() - started, bestScore]);
        } });
      const elapsedMs = performance.now() - started;
      if (budget === 'cap') assert.ok(best.evaluations <= config.nOptimRuns * config.maxEvaluationsPerRun);
      assert.ok(Number.isFinite(best.value));
      best.newRaw.forEach((raw, i) => {
        assert.ok(isInGamut(raw, config.colorSpace, config.gamutPreset));
        const norm = normalizeWithRange(raw, prep.ranges, config.colorSpace);
        for (const sets of prep.constraintContext.rowConstraintSets[i]) {
          assert.ok(normSatisfiesHardConstraints(norm, sets, sets.topology));
        }
      });
      const paletteHex = [...prep.currHex, ...best.newHex];
      const weakest = Object.fromEntries(prep.cvdStates.map((vision) => {
        const coords = paletteHex.map((hex) => coordsFromHexForDistanceMetric(hex, config.distanceMetric, vision, config.cvdModel));
        let min = Infinity;
        for (let i = 0; i < coords.length; i++) for (let j = i + 1; j < coords.length; j++) {
          min = Math.min(min, distanceBetweenCoords(coords[i], coords[j], config.distanceMetric));
        }
        return [vision, min];
      }));
      rows.push({ name, seed, source, searchStrategy, score: -best.value, evaluations: best.evaluations,
        elapsedMs, hex: best.newHex, duplicates: paletteHex.length - new Set(paletteHex).size, weakest, stops, curve });
    }
  }
  console.log(`${name}: ${seedCount} paired seeds complete`);
}
writeFileSync(out, JSON.stringify({
  base, budget, cases, variants, firstSeed, seedCount, wallMs, baseline: flags.baseline || null, node: process.version, rows,
}, null, 2) + '\n');
