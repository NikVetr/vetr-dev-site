// How often ui/drill.js `grade` accepts one real answer for another: for every
// distinct answer in a language's `text` and `romanization_*` columns, whether some
// *other* answer of the same column grades `right` against it, or failing that
// `marks`. The shares quoted in `grade`'s comment come from this.
//
//   node scripts/measure_grading.mjs [codes...]   (default: every language)
//
// Pairs are compared only where a verdict other than `wrong` is possible: within
// the typo budget in length, or within it once the marks are folded away.
import { readdir, readFile } from 'node:fs/promises';
import { parseTable } from '../core/csv.js';
import { grade, normalise } from '../ui/drill.js';

const ROOT = new URL('../data/lang/', import.meta.url);
const fold = (/** @type {string} */ v) => v.normalize('NFD').replace(/\p{Mn}/gu, '').normalize('NFC');
const budget = (/** @type {number} */ n) => Math.floor(n / 6);
const pct = (/** @type {number} */ x, /** @type {number} */ n) => (100 * x / n).toFixed(2);
const asked = process.argv.slice(2);
const codes = asked.length ? asked : (await readdir(ROOT)).filter((c) => c !== 'morse');
const total = { n: 0, right: 0, marks: 0 };
for (const code of codes) {
  /** @type {Map<string, Set<string>>} */ const columns = new Map();
  for (const file of (await readdir(new URL(`${code}/`, ROOT))).filter((f) => f.endsWith('.csv'))) {
    for (const row of parseTable(await readFile(new URL(`${code}/${file}`, ROOT), 'utf8'))) {
      for (const [key, value] of Object.entries(row)) {
        if (!(key === 'text' || key.startsWith('romanization_')) || !value?.trim()) continue;
        if (!columns.has(key)) columns.set(key, new Set());
        columns.get(key)?.add(value);
      }
    }
  }
  const line = { n: 0, right: 0, marks: 0 };
  for (const answers of columns.values()) {
    const items = [...answers].map((raw) => {
      const n = normalise(raw);
      return { raw, n, length: [...n].length, folded: [...fold(n)].length };
    });
    /** @type {Map<number, number[]>} */ const byLength = new Map();
    /** @type {Map<number, number[]>} */ const byFolded = new Map();
    items.forEach((item, i) => {
      byLength.set(item.length, [...(byLength.get(item.length) ?? []), i]);
      byFolded.set(item.folded, [...(byFolded.get(item.folded) ?? []), i]);
    });
    items.forEach((want, i) => {
      /** @type {Set<number>} */ const near = new Set();
      const cap = budget(want.length);
      const capFolded = budget(want.folded);
      for (let l = want.length - cap; l <= want.length + cap; l++) for (const j of byLength.get(l) ?? []) near.add(j);
      for (let l = want.folded - capFolded; l <= want.folded + capFolded; l++) for (const j of byFolded.get(l) ?? []) near.add(j);
      let best = 'wrong';
      for (const j of near) {
        if (j === i || items[j].n === want.n) continue;
        const verdict = grade(items[j].raw, want.raw);
        if (verdict === 'right') { best = verdict; break; }
        if (verdict === 'marks') best = verdict;
      }
      line.n += 1;
      if (best === 'right') line.right += 1;
      if (best === 'marks') line.marks += 1;
    });
  }
  console.log(`${code}\t${line.n} answers\tright ${pct(line.right, line.n)}%\tmarks ${pct(line.marks, line.n)}%`);
  total.n += line.n; total.right += line.right; total.marks += line.marks;
}
console.log(`all\t${total.n} answers\tright ${pct(total.right, total.n)}%\tmarks ${pct(total.marks, total.n)}%`);
