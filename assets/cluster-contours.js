// Exact outlines for unions of CSS grid cells. Grid coordinates use screen orientation:
// x grows right and y grows down. Filled cells remain on the right of every boundary edge.

/** @typedef {[number, number]} Point */
/** @typedef {{ from: Point, to: Point, direction: number }} Edge */

/** @param {readonly number[]} point */
const pointKey = (point) => `${point[0]},${point[1]}`;

/**
 * Return the union boundary of integer unit cells as closed, collinear-free loops.
 * Closing is implicit: the first vertex is not repeated at the end. Outer loops are
 * clockwise in screen coordinates and holes counterclockwise. Diagonal-only contacts
 * remain separate loops. Input order and duplicate cells do not affect the output.
 * @param {Iterable<readonly [number, number]>} cells
 * @returns {Point[][]}
 */
export function traceCellContours(cells) {
  if (cells == null || typeof cells[Symbol.iterator] !== 'function') {
    throw new TypeError('Contour cells must be iterable coordinate pairs');
  }
  /** @type {Map<string, Point>} */
  const unique = new Map();
  for (const cell of cells) {
    if (!Array.isArray(cell) || cell.length !== 2 || cell.some((value) => !Number.isSafeInteger(value) || value >= Number.MAX_SAFE_INTEGER)) {
      throw new TypeError('Contour cells must contain two safe integer coordinates with safe upper corners');
    }
    unique.set(pointKey(cell), [cell[0], cell[1]]);
  }
  /** @type {Map<string, Edge>} */
  const edges = new Map();
  for (const [x, y] of [...unique.values()].sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
    /** @type {Point[]} */
    const corners = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
    for (let direction = 0; direction < 4; direction++) {
      const from = corners[direction], to = corners[(direction + 1) % 4];
      const reverse = `${pointKey(to)}>${pointKey(from)}`;
      if (!edges.delete(reverse)) edges.set(`${pointKey(from)}>${pointKey(to)}`, { from, to, direction });
    }
  }
  /** @type {Map<string, Edge[]>} */
  const outgoing = new Map();
  for (const edge of edges.values()) {
    const key = pointKey(edge.from);
    if (!outgoing.has(key)) outgoing.set(key, []);
    outgoing.get(key)?.push(edge);
  }
  const remaining = new Set(edges.values());
  const ordered = [...remaining].sort((a, b) => a.from[1] - b.from[1] || a.from[0] - b.from[0] || a.direction - b.direction);
  /** @type {Point[][]} */
  const loops = [];
  // Right, straight, left, reverse. Turning right at a diagonal junction traces each
  // filled component separately instead of joining it to its corner-touching neighbour.
  const turnRank = [1, 0, 3, 2];
  for (const first of ordered) {
    if (!remaining.has(first)) continue;
    /** @type {Point[]} */
    const loop = [];
    let edge = first;
    do {
      loop.push(edge.from);
      remaining.delete(edge);
      if (pointKey(edge.to) === pointKey(first.from)) break;
      const candidates = (outgoing.get(pointKey(edge.to)) || []).filter((next) => remaining.has(next));
      candidates.sort((a, b) => turnRank[(a.direction - edge.direction + 4) % 4] - turnRank[(b.direction - edge.direction + 4) % 4]);
      if (!candidates.length) throw new Error('Contour boundary is not closed');
      edge = candidates[0];
    } while (true);
    // A cavity may touch the exterior at a single lattice vertex. Split the resulting
    // self-touch into simple outer/hole rings before callers inset or round the corners.
    const pending = [loop];
    while (pending.length) {
      const part = /** @type {Point[]} */ (pending.pop());
      const seen = new Map();
      const repeated = part.findIndex((point, index) => {
        const key = pointKey(point);
        if (seen.has(key)) return true;
        seen.set(key, index);
        return false;
      });
      if (repeated >= 0) {
        const firstIndex = seen.get(pointKey(part[repeated]));
        pending.push(part.slice(firstIndex, repeated), [...part.slice(0, firstIndex), ...part.slice(repeated)]);
        continue;
      }
      const corners = part.filter((point, index) => {
        const previous = part[(index + part.length - 1) % part.length];
        const next = part[(index + 1) % part.length];
        return (point[0] - previous[0]) * (next[1] - point[1]) !== (point[1] - previous[1]) * (next[0] - point[0]);
      });
      const start = corners.reduce((best, point, index) => point[1] < corners[best][1] || (point[1] === corners[best][1] && point[0] < corners[best][0]) ? index : best, 0);
      loops.push([...corners.slice(start), ...corners.slice(0, start)]);
    }
  }
  return loops.sort((a, b) => a[0][1] - b[0][1] || a[0][0] - b[0][0]);
}

/**
 * Convert an implicitly closed orthogonal pixel-coordinate contour to an SVG path.
 * Each corner's radius is capped at half either neighbouring segment, so short steps
 * cannot overshoot. Radius zero retains sharp corners. No DOM or SVG library is needed.
 * @param {readonly (readonly [number, number])[]} points
 * @param {number} [radius]
 * @returns {string}
 */
export function roundedContourPath(points, radius = 8) {
  if (!Number.isFinite(radius) || radius < 0) throw new TypeError('Contour radius must be finite and nonnegative');
  if (!Array.isArray(points) || points.length < 4 || points.some((point) => !Array.isArray(point) || point.length !== 2 || point.some((value) => !Number.isFinite(value)))) {
    throw new TypeError('A contour needs at least four finite coordinate pairs');
  }
  const corners = points.map((point, index) => {
    const previous = points[(index + points.length - 1) % points.length];
    const next = points[(index + 1) % points.length];
    const dx = point[0] - previous[0], dy = point[1] - previous[1];
    const ex = next[0] - point[0], ey = next[1] - point[1];
    const before = Math.abs(dx) + Math.abs(dy), after = Math.abs(ex) + Math.abs(ey);
    if (!before || !after || !Number.isFinite(before) || !Number.isFinite(after) || (dx && dy) || (ex && ey)) throw new TypeError('Contour segments must be finite, nonzero and axis-aligned');
    const r = Math.min(radius, before / 2, after / 2);
    return { point, entry: [point[0] - dx / before * r, point[1] - dy / before * r], exit: [point[0] + ex / after * r, point[1] + ey / after * r] };
  });
  if (!radius) return `M ${points.map((point) => point.join(' ')).join(' L ')} Z`;
  let path = `M ${corners[0].entry.join(' ')}`;
  for (const [index, corner] of corners.entries()) {
    if (index) path += ` L ${corner.entry.join(' ')}`;
    path += ` Q ${corner.point.join(' ')} ${corner.exit.join(' ')}`;
  }
  return `${path} Z`;
}

/** @typedef {{ column: number, row: number, width: number, height: number, group: string }} GroupTile */
/** @typedef {{ top: number, right: number, bottom: number, left: number }} Sides */

/**
 * Extra margins, in grid gaps, that set neighbouring tiles of different groups `extra` gaps
 * further apart while tiles of one group keep a single gap. Tiles are 0-based rectangles of
 * cells that do not overlap. Along each grid line, every same-group contact must sum to zero
 * and every cross-group contact to `extra`. A run of contacts linked through shared tiles has
 * one free shift; where a staircase step leaves both facing sides touching their own group,
 * the run must shift into a gutter (a negative margin widens that tile). Each line takes the
 * shifts that keep consecutive edges of one group in line, then the most even split.
 * @param {readonly GroupTile[]} tiles
 * @param {number} [extra]
 * @returns {Sides[]}
 */
export function groupSeparations(tiles, extra = 2) {
  /** @type {Map<string, number>} */
  const owner = new Map();
  tiles.forEach((tile, index) => {
    for (let y = tile.row; y < tile.row + tile.height; y++) for (let x = tile.column; x < tile.column + tile.width; x++) {
      if (owner.has(pointKey([x, y]))) throw new Error('Separated tiles must not overlap');
      owner.set(pointKey([x, y]), index);
    }
  });
  const columns = Math.max(...tiles.map((tile) => tile.column + tile.width));
  const rows = Math.max(...tiles.map((tile) => tile.row + tile.height));
  /** @type {Sides[]} */
  const separations = tiles.map(() => ({ top: 0, right: 0, bottom: 0, left: 0 }));
  // Each interior grid line, as the tiles before and after it at each unit along it.
  for (let x = 1; x < columns; x++) separateLine(Array.from({ length: rows }, (_, y) => [owner.get(pointKey([x - 1, y])), owner.get(pointKey([x, y]))]), 'right', 'left');
  for (let y = 1; y < rows; y++) separateLine(Array.from({ length: columns }, (_, x) => [owner.get(pointKey([x, y - 1])), owner.get(pointKey([x, y]))]), 'bottom', 'top');
  return separations;

  /** @param {(number | undefined)[][]} units @param {keyof Sides} before @param {keyof Sides} after */
  function separateLine(units, before, after) {
    /** A side's margin is offset + sign × its run's shift; `own` marks a same-group contact.
     * @typedef {{ tile: number, side: keyof Sides, offset: number, sign: number, own: boolean }} Side */
    /** @type {{ sides: Map<string, Side>, first: [Side, Side], last: [Side, Side], follows: boolean }[]} */
    const runs = [];
    let run = null;
    for (const [b, a] of units) {
      if (b === a) { run = null; continue; } // a tile spans the line
      if (b === undefined || a === undefined) continue; // a hole, with no contact
      const sum = tiles[b].group === tiles[a].group ? 0 : extra;
      const kb = `${b} ${before}`, ka = `${a} ${after}`;
      if (!run || (!run.sides.has(kb) && !run.sides.has(ka))) {
        run = { sides: new Map(), first: /** @type {any} */ (null), last: /** @type {any} */ (null), follows: Boolean(run) };
        runs.push(run);
      }
      const { sides } = run;
      if (!sides.size) sides.set(kb, { tile: b, side: before, offset: 0, sign: 1, own: false });
      const from = /** @type {Side} */ (sides.get(kb) ?? sides.get(ka));
      for (const [key, tile, side] of /** @type {const} */ ([[kb, b, before], [ka, a, after]])) {
        let current = sides.get(key);
        if (current !== from) {
          const offset = sum - from.offset, sign = -from.sign;
          if (!current) sides.set(key, current = { tile, side, offset, sign, own: false });
          else if (current.offset !== offset || current.sign !== sign) throw new Error('Separation constraints are inconsistent');
        }
        if (!sum) current.own = true;
      }
      run.last = [/** @type {Side} */ (sides.get(kb)), /** @type {Side} */ (sides.get(ka))];
      run.first ??= run.last;
    }
    // Dynamic programming over each run's shift: misaligned edges of one group cost 1 per gap
    // where runs meet; a small cost prefers half of `extra` on sides facing only other groups.
    const shifts = Array.from({ length: 4 * extra + 1 }, (_, i) => i - 2 * extra);
    const margin = (/** @type {Side} */ side, /** @type {number} */ shift) => side.offset + side.sign * shift;
    const preference = (/** @type {Side} */ side, /** @type {number} */ shift) => Math.abs(margin(side, shift) - (side.own ? 0 : extra / 2)) / 256;
    /** @type {{ cost: number, from: number }[][]} */
    const table = [];
    runs.forEach((current, r) => {
      table.push(shifts.map((shift) => {
        const here = [...current.sides.values()].reduce((sum, side) => sum + preference(side, shift), 0);
        if (!r) return { cost: here, from: -1 };
        const previous = runs[r - 1];
        return shifts.reduce((best, back, from) => {
          let cost = table[r - 1][from].cost + here;
          if (current.follows) for (const k of [0, 1]) {
            const end = previous.last[k], start = current.first[k];
            if (tiles[end.tile].group === tiles[start.tile].group) cost += Math.abs(margin(end, back) - margin(start, shift));
          }
          return cost < best.cost ? { cost, from } : best;
        }, { cost: Infinity, from: -1 });
      }));
    });
    let choice = table.length ? table[table.length - 1].reduce((best, entry, i, all) => entry.cost < all[best].cost ? i : best, 0) : -1;
    for (let r = runs.length - 1; r >= 0; r--) {
      for (const side of runs[r].sides.values()) separations[side.tile][side.side] = margin(side, shifts[choice]);
      choice = table[r][choice].from;
    }
  }
}
