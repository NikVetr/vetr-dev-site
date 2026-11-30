// No two pieces of a letter may overlap or come close enough to read as touching. Each piece's
// filled outline is sampled into a polygon in letter coordinates; two pieces pass when their
// outlines are disjoint and at least MIN_GAP apart. MIN_GAP is a fifth of the 199-unit stem width
// (40 units), so a gap stays visible at text sizes; the logo letters keep about 96 units between a
// stem end and its head.
// Usage: node tests/overlap.browser.mjs [--list]  (--list prints every variant's closest pair)
import assert from 'node:assert/strict';
import { openPage } from '../../scripts/landing-art/browser.mjs';

const MIN_GAP = 40;
// Extra variants kept on purpose although their pieces overlap or come within MIN_GAP, never as
// a starting variant (see defaultLetters in app.js): the cap-height forms whose column heads touch
// or whose crossbar runs under the legs (A3 B3 E3 F3 H3 K3 P3 R3 S3) and the full-width
// cap-height Z (Z3), generated grid alternatives (variant 2), the earlier B, N and V designs
// (B4, B5, N3, N4, V4) and the author's K, whose stem runs behind a head (K4, K5).
const KEPT_OVERLAPPING = new Set([
  'A3', 'B3', 'E3', 'F3', 'H3', 'K3', 'P3', 'R3', 'S3', 'Z3',
  'A2', 'B2', 'D2', 'E2', 'F2', 'G2', 'H2', 'K2', 'N2', 'P2', 'R2', 'S2',
  'B4', 'B5', 'N3', 'N4', 'V4', 'K4', 'K5'
]);

const run = await openPage('motrpac-alphabet/');
try {
  const report = await run.page.evaluate((minGap) => {
    const outline = (shape) => {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', shapePath(shape));
      const length = path.getTotalLength();
      const count = Math.max(48, Math.ceil(length / 25));
      const points = [];
      for (let i = 0; i < count; i++) points.push(transformShapePoint(path.getPointAtLength(length * i / count), shape));
      return points;
    };
    const inside = (p, poly) => {
      let hit = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
      }
      return hit;
    };
    const pointSegment = (p, a, b) => {
      const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
      return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
    };
    const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const segmentsCross = (a, b, c, d) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
    // Distance between two outlines; zero when they cross or one lies inside the other.
    const gap = (A, B) => {
      if (A.some((p) => inside(p, B)) || B.some((p) => inside(p, A))) return 0;
      let best = Infinity;
      for (let i = 0; i < A.length; i++) {
        const a = A[i], a2 = A[(i + 1) % A.length];
        for (let j = 0; j < B.length; j++) {
          const b = B[j], b2 = B[(j + 1) % B.length];
          if (segmentsCross(a, a2, b, b2)) return 0;
          best = Math.min(best, pointSegment(a, b, b2), pointSegment(b, a, a2));
        }
      }
      return best;
    };
    const letters = defaultLetters();
    const rows = [];
    for (const letter of LETTERS) {
      letters[letter].variants.forEach((shapes, variant) => {
        const outlines = shapes.map(outline);
        let closest = { gap: Infinity, pair: null };
        for (let i = 0; i < outlines.length; i++) {
          for (let j = i + 1; j < outlines.length; j++) {
            const g = gap(outlines[i], outlines[j]);
            if (g < closest.gap) closest = { gap: g, pair: [i, j] };
          }
        }
        rows.push({ id: `${letter}${variant + 1}`, letter, variant, gap: closest.gap, pair: closest.pair, pieces: shapes.length, overlapping: closest.gap < minGap });
      });
    }
    return rows;
  }, MIN_GAP);
  if (process.argv.includes('--list')) {
    for (const r of report) console.log(r.id.padEnd(4), r.overlapping ? 'OVERLAP' : 'ok     ', Number.isFinite(r.gap) ? r.gap.toFixed(1) : '-', r.pair ? `pieces ${r.pair.join('/')}` : '');
  }
  const overlapping = report.filter((r) => r.overlapping).map((r) => r.id);
  const defaults = report.filter((r) => r.variant === 0 && r.overlapping).map((r) => r.id);
  assert.deepEqual(defaults, [], `starting variants with overlapping or touching pieces: ${defaults.join(', ')}`);
  assert.deepEqual(report.filter((r) => 'MW'.includes(r.letter) && r.overlapping).map((r) => r.id), []);
  assert.deepEqual(overlapping.filter((id) => !KEPT_OVERLAPPING.has(id)), [], `unexpected overlapping variants: ${overlapping.join(', ')}`);
  assert.deepEqual([...KEPT_OVERLAPPING].filter((id) => !overlapping.includes(id)), [], 'listed overlapping variants that no longer overlap');
  console.log(`No starting variant has overlapping pieces (minimum gap ${MIN_GAP} units); kept overlapping extras: ${[...KEPT_OVERLAPPING].join(', ') || 'none'}.`);
  if (run.errors.length) throw new Error(run.errors.join('\n'));
} finally {
  await run.close();
}
