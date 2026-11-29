import test from 'node:test';
import assert from 'node:assert/strict';
import { extent, seqLength } from '../rstats.js';

test('seqLength matches R seq(from, to, length.out = n) at the small lengths', () => {
  assert.deepEqual(seqLength(1, 5, 0), []); // seq(1, 5, length.out = 0) is integer(0)
  assert.deepEqual(seqLength(3, 3, 0), []);
  assert.deepEqual(seqLength(1, 5, 1), [1]);
  assert.deepEqual(seqLength(1, 5, 2), [1, 5]);
  assert.deepEqual(seqLength(1, 5, 3), [1, 3, 5]);
  assert.deepEqual(seqLength(2, 2, 3), [2, 2, 2]);
});

test('extent is the min and max over every array, for arrays too long to spread into Math.min', () => {
  assert.deepEqual(extent([3, -1, 2]), [-1, 3]);
  assert.deepEqual(extent([3, -1], Float64Array.of(7, 0)), [-1, 7]);
  assert.deepEqual(extent([]), [Infinity, -Infinity]);
  assert.deepEqual(extent([1, NaN, 2]), [NaN, NaN]);
  const long = Float64Array.from({ length: 2_000_000 }, (_, i) => Math.sin(i));
  assert.throws(() => Math.min(...long), RangeError);
  assert.deepEqual(extent(long), [long.reduce((a, b) => Math.min(a, b)), long.reduce((a, b) => Math.max(a, b))]);
});
