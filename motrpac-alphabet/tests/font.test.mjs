import test from 'node:test';
import assert from 'node:assert/strict';
import fontkit from '../../shared/vendor/fontkit.esm.js';
import { buildFont, FontExportError } from '../font-export.js';

const rectangle = (x, y, width, height, fill = '#46257e') => ({ fill,
  points: [{x,y}, {x:x+width,y}, {x:x+width,y:y+height}, {x,y:y+height}] });
const letters = [{ letter: 'A', layers: [rectangle(30, 40, 60, 100), rectangle(90, 50, 20, 20, '#b40e2c')] },
  { letter: 'M', layers: [rectangle(5, 10, 100, 100)] }];

test('font parser reads names, cmap aliases, metrics and colour layers', () => {
  const result = buildFont({ letters, family: 'Test alphabet' });
  const font = fontkit.create(result.bytes);
  assert.equal(font.familyName, 'Test alphabet');
  assert.equal(font.unitsPerEm, 2048);
  assert.equal(font.glyphForCodePoint(65).id, font.glyphForCodePoint(97).id);
  assert.equal(font.glyphForCodePoint(48).id, 0);
  assert.equal(font.glyphForCodePoint(32).advanceWidth, 600);
  // The tallest letter takes the 1,434-unit cap height; each glyph gets 120-unit sidebearings.
  assert.equal(font.glyphForCodePoint(65).advanceWidth, 1387);
  assert.equal(font.glyphForCodePoint(77).advanceWidth, 1674);
  const a = font.glyphForCodePoint(65);
  assert.equal(a.bbox.minY, 0);
  assert.equal(a.bbox.maxY, 1434);
  assert.equal(a.layers.length, 2);
  assert.equal(font.getGlyph(a.layers[0].glyph.id).bbox.minX, 120);
  assert.equal(result.missing.length, 24);
});

test('a shared cap height puts every letter on one baseline, with descenders below it', () => {
  const tail = { letter: 'Q', baseline: 110, layers: [rectangle(5, 10, 100, 100), rectangle(70, 90, 40, 40, '#b40e2c')] };
  const font = fontkit.create(buildFont({ capHeight: 100, letters: [letters[1], tail] }).bytes);
  assert.deepEqual([font.capHeight, font.xHeight, font.ascent, font.descent, font.lineGap], [1434, 1434, 1638, -410, 410]);
  assert.deepEqual([font['OS/2'].typoAscender, font['OS/2'].typoDescender, font['OS/2'].typoLineGap], [1638, -410, 410]);
  const m = font.glyphForCodePoint(77).bbox, q = font.glyphForCodePoint(81).bbox;
  assert.deepEqual([m.minY, m.maxY, q.maxY], [0, 1434, 1434]);
  assert.equal(q.minY, -287);
  assert.ok(font['OS/2'].winDescent >= -q.minY && font['OS/2'].winAscent >= q.maxY);
  assert.throws(() => buildFont({ capHeight: 0, letters }), /capHeight/);
  assert.throws(() => buildFont({ letters: [{ ...letters[0], baseline: NaN }] }), /baseline/);
});

test('monochrome font has identical base outlines and spacing without COLR tables', () => {
  const color = fontkit.create(buildFont({ letters }).bytes);
  const mono = fontkit.create(buildFont({ letters, color: false }).bytes);
  const a = mono.glyphForCodePoint(65);
  const c = color.glyphForCodePoint(65);
  assert.equal(a.advanceWidth, c.advanceWidth);
  assert.deepEqual(a.path.commands, c.layers.flatMap(layer => layer.glyph.path.commands));
  assert.equal(mono.directory.tables.COLR, undefined);
});

test('font rejects invalid contours, duplicate letters and pathological dimensions', () => {
  assert.throws(() => buildFont({ letters: [] }), FontExportError);
  assert.throws(() => buildFont({ letters: [letters[0], letters[0]] }), /unique/);
  assert.throws(() => buildFont({ letters, family: '' }), /family name/);
  assert.throws(() => buildFont({ letters: [{ letter: 'A', layers: [rectangle(0,0,1e7,1)] }] }), /too wide/);
  assert.throws(() => buildFont({ letters: [{ letter: 'A', layers: [rectangle(NaN,0,1,1)] }] }), /invalid/);
});

test('whole-font checksum matches OpenType specification', () => {
  const {bytes} = buildFont({ letters });
  const view = new DataView(bytes.buffer);
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) sum = (sum + view.getUint32(i)) >>> 0;
  assert.equal(sum, 0xB1B0AFBA);
});
