// Summarize benchmark-search.mjs outputs as Markdown tables.
// node scripts/summarize-benchmark.mjs RESULT.json [MORE.json ...]
// Paired differences are against Classic and Hybrid, per seed; SE is the
// standard error of the mean paired difference across seeds. The target for time and
// evaluations to target is the median final Classic score in that case.
import { readFileSync } from 'node:fs';

const files = process.argv.slice(2);
if (!files.length) throw new Error('Pass one or more benchmark JSON files.');
const median = (values) => {
  const v = values.slice().sort((a, b) => a - b);
  const i = v.length >> 1;
  return v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2;
};
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const sd = (v) => Math.sqrt(v.reduce((a, b) => a + (b - mean(v)) ** 2, 0) / (v.length - 1));
const fmt = (x, digits = 3) => Number.isFinite(x) ? x.toFixed(digits) : '—';
const paired = (rows, reference) => {
  const diffs = rows.map((r) => r.score - reference.find((b) => b.seed === r.seed).score);
  return { mean: mean(diffs), se: sd(diffs) / Math.sqrt(diffs.length),
    wins: diffs.filter((d) => d > 1e-9).length, losses: diffs.filter((d) => d < -1e-9).length };
};
const reach = (row, target) => row.curve.find(([, , score]) => score >= target - 1e-12) || null;

for (const file of files) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  for (const [name] of data.cases) {
    const caseRows = data.rows.filter((r) => r.name === name);
    if (!caseRows.length) continue;
    const byVariant = new Map(['random', 'hybrid', 'population'].map((v) => [v, caseRows.filter((r) => r.searchStrategy === v)]));
    const classic = byVariant.get('random');
    const hybrid = byVariant.get('hybrid');
    const target = median(classic.map((r) => r.score));
    const limits = data.budget === 'cap'
      ? `${data.base.nOptimRuns} restarts × ${data.base.maxEvaluationsPerRun} evaluations`
      : `${data.base.nOptimRuns} restarts × ${data.base.nmIterations} iterations, no cap`;
    console.log(`\n### ${name} (${limits}; ${classic.length} seeds from ${data.firstSeed}; target ${fmt(target)})\n`);
    console.log('| Strategy | Median | SD | Δ vs Classic ± SE | W/L | Δ vs Hybrid ± SE | W/L | Evaluations | ms | Reached target | Evals to target | ms to target |');
    console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const [variant, rows] of byVariant) {
      const scores = rows.map((r) => r.score);
      const vsClassic = paired(rows, classic), vsHybrid = paired(rows, hybrid);
      const hits = rows.map((r) => reach(r, target));
      const toTarget = (i) => median(hits.map((h) => h ? h[i] : Infinity));
      if (rows.some((r) => r.duplicates)) throw new Error(`${name} ${variant}: duplicate colors`);
      console.log(`| ${variant} | ${fmt(median(scores))} | ${fmt(sd(scores))} | ${fmt(vsClassic.mean)} ± ${fmt(vsClassic.se)} | ${vsClassic.wins}/${vsClassic.losses}`
        + ` | ${fmt(vsHybrid.mean)} ± ${fmt(vsHybrid.se)} | ${vsHybrid.wins}/${vsHybrid.losses}`
        + ` | ${Math.round(median(rows.map((r) => r.evaluations)))} | ${Math.round(median(rows.map((r) => r.elapsedMs)))}`
        + ` | ${hits.filter(Boolean).length}/${rows.length} | ${fmt(toTarget(0), 0)} | ${fmt(toTarget(1), 0)} |`);
    }
  }
}
