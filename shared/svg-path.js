// SVG path data (a `d` attribute) read by the path grammar of SVG 2 (§9.3.9), as absolute
// segments that each tool flattens its own way. Numbers may carry exponents (`1e-3`), a
// command repeats while numbers follow it (after M as line-tos), arc flags may be written
// without separators (`a1 1 0 0010 10`), H and V become lines, and S and T get their
// reflected control points. Anything else throws, saying where the data went wrong.

/** @typedef {[number, number]} Point */
/**
 * @typedef {{ type: 'M', to: Point }
 *   | { type: 'L', from: Point, to: Point }
 *   | { type: 'C', from: Point, c1: Point, c2: Point, to: Point }
 *   | { type: 'Q', from: Point, c: Point, to: Point }
 *   | { type: 'A', from: Point, rx: number, ry: number, rotation: number, large: boolean, sweep: boolean, to: Point }
 *   | { type: 'Z', from: Point, to: Point }} Segment
 */

const COMMANDS = 'MLHVCSQTAZ';
const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;
const SEPARATOR = /[\s,]*/y;

/**
 * @param {string} d
 * @returns {Segment[]}
 */
export function pathSegments(d) {
  let pos = 0;
  /** @param {string} problem @returns {never} */
  const fail = (problem) => {
    throw new Error(`SVG path data ${problem} at character ${pos + 1}: "${d.slice(0, 60)}${d.length > 60 ? '…' : ''}"`);
  };
  const skip = () => { SEPARATOR.lastIndex = pos; SEPARATOR.exec(d); pos = SEPARATOR.lastIndex; };
  const number = () => {
    skip();
    NUMBER.lastIndex = pos;
    const m = NUMBER.exec(d);
    if (!m) fail(pos < d.length ? `has "${d[pos]}" where a number belongs` : 'ends early');
    const value = Number(m[0]);
    if (!Number.isFinite(value)) fail(`has the number ${m[0]}, which is out of range`);
    pos = NUMBER.lastIndex;
    return value;
  };
  const flag = () => {
    skip();
    if (d[pos] !== '0' && d[pos] !== '1') fail(pos < d.length ? `has "${d[pos]}" where an arc flag (0 or 1) belongs` : 'ends early');
    return d[pos++] === '1';
  };

  /** @type {Segment[]} */
  const out = [];
  /** @type {Point} */ let cur = [0, 0];
  /** @type {Point} */ let start = [0, 0];
  let cmd = '';
  skip();
  while (pos < d.length) {
    const ch = d[pos];
    if (/[A-Za-z]/.test(ch)) {
      if (!COMMANDS.includes(ch.toUpperCase())) fail(`has the unknown command "${ch}"`);
      if (!out.length && ch.toUpperCase() !== 'M') fail('does not start with M');
      cmd = ch;
      pos++;
    } else if (!cmd) fail('does not start with M');
    else if (cmd.toUpperCase() === 'Z') fail('has a number after Z');
    const C = cmd.toUpperCase();
    const rel = cmd !== C;
    const from = cur;
    /** @returns {Point} */
    const point = () => {
      const x = number();
      const y = number();
      return rel ? [from[0] + x, from[1] + y] : [x, y];
    };
    const prev = out[out.length - 1];
    /** @type {Segment} */
    let seg;
    if (C === 'M') {
      seg = { type: 'M', to: point() };
      start = seg.to;
      cmd = rel ? 'l' : 'L'; // further pairs are line-tos
    } else if (C === 'Z') seg = { type: 'Z', from, to: start };
    else if (C === 'L') seg = { type: 'L', from, to: point() };
    else if (C === 'H') { const x = number(); seg = { type: 'L', from, to: [rel ? from[0] + x : x, from[1]] }; }
    else if (C === 'V') { const y = number(); seg = { type: 'L', from, to: [from[0], rel ? from[1] + y : y] }; }
    else if (C === 'C') seg = { type: 'C', from, c1: point(), c2: point(), to: point() };
    else if (C === 'S') {
      const c1 = prev?.type === 'C' ? reflect(prev.c2, from) : from;
      seg = { type: 'C', from, c1, c2: point(), to: point() };
    } else if (C === 'Q') seg = { type: 'Q', from, c: point(), to: point() };
    else if (C === 'T') seg = { type: 'Q', from, c: prev?.type === 'Q' ? reflect(prev.c, from) : from, to: point() };
    else {
      const rx = number(), ry = number(), rotation = number(), large = flag(), sweep = flag();
      seg = { type: 'A', from, rx, ry, rotation, large, sweep, to: point() };
    }
    out.push(seg);
    cur = seg.to;
    skip();
  }
  return out;
}

/** @param {Point} p @param {Point} about @returns {Point} */
const reflect = (p, about) => [2 * about[0] - p[0], 2 * about[1] - p[1]];
