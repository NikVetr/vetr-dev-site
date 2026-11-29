// node --test layout-gui/tests/hash.test.mjs
// A layout link decodes to the layout it was made from, including coordinates past 35 (two
// base-36 digits), and links written before the dotted form still open.
import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeLayout, encodeLayout } from '../modules/geometry.js';

test('a 40 × 40 layout survives its link', () => {
    const layout = { rows: 40, cols: 40, aspect: null, aliases: ['all', 'corner'],
        rects: [{ r0: 0, c0: 0, r1: 36, c1: 40 }, { r0: 36, c0: 0, r1: 40, c1: 3 }] };
    const hash = encodeLayout(layout);
    assert.equal(hash, '14.14|0.0.10.14;10.0.14.3|all,corner');
    assert.deepEqual(decodeLayout(hash), layout);
});

test('small layouts keep the compact four-digit form, and old links decode', () => {
    const layout = { rows: 3, cols: 4, aspect: 1.5, aliases: ['Smith, Jane', ''],
        rects: [{ r0: 0, c0: 0, r1: 1, c1: 2 }, { r0: 1, c0: 2, r1: 3, c1: 4 }] };
    const hash = encodeLayout(layout);
    assert.equal(hash, '3.4.15o|0012;1234|Smith%2C%20Jane,');
    assert.deepEqual(decodeLayout(hash), layout);
});

test('malformed rectangles are refused, not read as other coordinates', () => {
    assert.equal(decodeLayout('14.14|001414|'), null, 'six digits are neither form');
    assert.equal(decodeLayout('4.4|0.0.1|'), null);
    assert.equal(decodeLayout('4.4|00x!|'), null);
    assert.equal(decodeLayout('|0011|'), null);
});
