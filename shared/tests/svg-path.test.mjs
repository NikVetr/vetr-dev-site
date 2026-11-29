import test from 'node:test';
import assert from 'node:assert/strict';
import { pathSegments } from '../svg-path.js';

const ends = (/** @type {string} */ d) => pathSegments(d).map((s) => `${s.type}${s.to.join(',')}`);

test('numbers take exponents, and a command repeats while numbers follow it', () => {
  assert.deepEqual(ends('M0 0 1e-3 1'), ['M0,0', 'L0.001,1']); // after M, further pairs are line-tos
  assert.deepEqual(ends('M1E1-2e+0L.5.5-1-1'), ['M10,-2', 'L0.5,0.5', 'L-1,-1']);
  assert.deepEqual(ends('m1 1 2 2h3v-1H0V0z l1,1'), ['M1,1', 'L3,3', 'L6,3', 'L6,2', 'L0,2', 'L0,0', 'Z1,1', 'L2,2']);
  assert.deepEqual(ends('M0 0c1 1 2 2 3 3 1 1 2 2 3 3'), ['M0,0', 'C3,3', 'C6,6']);
});

test('arc flags may be written without separators', () => {
  const [, arc] = pathSegments('M0 0a5 5 30 0110 0');
  assert.deepEqual(arc, { type: 'A', from: [0, 0], rx: 5, ry: 5, rotation: 30, large: false, sweep: true, to: [10, 0] });
  assert.deepEqual(pathSegments('M0 0 A 5,5 0 1,0 10,0')[1], { ...arc, rotation: 0, large: true, sweep: false });
});

test('S and T reflect the previous control only after a curve of their own kind', () => {
  const [, c, s] = pathSegments('M0 0 C0 1 2 1 2 0 S4 -1 4 0');
  assert.equal(c.type, 'C');
  assert.deepEqual(s, { type: 'C', from: [2, 0], c1: [2, -1], c2: [4, -1], to: [4, 0] });
  assert.deepEqual(pathSegments('M0 0 Q1 1 2 0 S3 1 4 0')[2], { type: 'C', from: [2, 0], c1: [2, 0], c2: [3, 1], to: [4, 0] });
  assert.deepEqual(pathSegments('M0 0 Q1 1 2 0 t2 0')[2], { type: 'Q', from: [2, 0], c: [3, -1], to: [4, 0] });
  assert.deepEqual(pathSegments('M0 0 C0 1 2 1 2 0 T4 0')[2], { type: 'Q', from: [2, 0], c: [2, 0], to: [4, 0] });
});

test('malformed data throws instead of guessing, and always returns', () => {
  for (const [d, problem] of /** @type {[string, RegExp][]} */ ([
    ['M0 0Z1 2', /a number after Z at character 6/],
    ['M0 0 L10 10Z 5', /a number after Z/],
    ['L1 1', /does not start with M/],
    ['10 10', /does not start with M/],
    ['M0 0 X1 1', /unknown command "X"/],
    ['M0 0 L1', /ends early/],
    ['M0 0 L1 e', /"e" where a number belongs/],
    ['M0 0 A1 1 0 2 0 5 5', /"2" where an arc flag/],
    ['M0 0 L1e999 0', /out of range/],
  ])) assert.throws(() => pathSegments(d), problem, d);
  assert.deepEqual(pathSegments(''), []);
  assert.deepEqual(pathSegments(' \n'), []);
  // Every step consumes a command or a number, so no input can stall the reader.
  const alphabet = 'MmLlHhVvCcSsQqTtAaZz0123456789.-+eE ,';
  let seed = 7;
  for (let n = 0; n < 3000; n++) {
    let d = 'M';
    for (let k = 0; k < 24; k++) { seed = (seed * 1103515245 + 12345) % 2147483648; d += alphabet[seed % alphabet.length]; }
    try { pathSegments(d); } catch (error) { assert.match(/** @type {Error} */ (error).message, /^SVG path data /); }
  }
});
