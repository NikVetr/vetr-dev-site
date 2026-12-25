import test from 'node:test';
import assert from 'node:assert/strict';
import { importSheetCsv, CSV_HEADER, setItemInclusion, itemIncluded, sheetCsvRecords, editOverride } from '../ui/io.js';
import { serialize } from '../core/csv.js';
import { buildBlocks } from '../core/pack.js';
import { faceToSvg } from '../render/svg.js';

test('reimporting a custom row replaces both its wording and exclusion', () => {
  const corpus = { concepts: {}, sectionById: { basics: {} } };
  const csv = (/** @type {string} */ include, /** @type {string} */ text) => serialize(CSV_HEADER, [{
    concept_id: 'custom.one', section_id: 'basics', template: 'entry', include,
    target_text: text, gloss: 'Hello', importance: '0.5',
  }]);
  const first = importSheetCsv(csv('no', 'old'), corpus, { overrides: {}, extras: [] });
  const next = importSheetCsv(csv('yes', 'new'), corpus, first.edits);
  assert.deepEqual(next.problems, []);
  assert.equal(next.edits.extras.length, 1);
  assert.equal(next.edits.overrides['custom.one'].include, true);
  assert.equal(next.edits.overrides['custom.one'].values.script, 'new');
  assert.equal(next.edits.extras[0].values.script, 'new');
  assert.equal(importSheetCsv(csv('yes', 'new').replace('entry', 'missing'), corpus, first.edits).problems.length, 1);
});

test('a mixed CSV reports each unusable row and keeps the valid custom phrase', () => {
  const corpus = { concepts: {}, sectionById: { basics: {} } };
  const row = { concept_id: 'custom.one', section_id: 'basics', target_text: 'Hola', gloss: 'Hello' };
  const csv = serialize(CSV_HEADER, [
    { ...row, concept_id: '' },
    { ...row, concept_id: 'missing', section_id: 'unknown' },
    { ...row, concept_id: 'empty', gloss: '' },
    { ...row, concept_id: 'note', template: 'note' },
    row,
  ]);
  const result = importSheetCsv(csv, corpus, { overrides: {}, extras: [] });
  assert.deepEqual(result.problems.map(problem => problem.split(':')[0]), ['row 2', 'row 3', 'row 4', 'row 5']);
  assert.deepEqual(result.edits.extras.map(extra => extra.conceptId), ['custom.one']);
  assert.deepEqual(result.inclusion, { 'custom.one': true });
  assert.equal(result.edits.extras[0].values.script, 'Hola');
});

test('checkbox choices can reenable legacy imported exclusions without losing wording', () => {
  const section = { section_id: 'basics', group: 'basics', color_role: 'comm', default_level: '1' };
  const concept = { concept_id: 'basics.hello', section_id: 'basics', default_template: 'entry', importance: '1' };
  const corpus = /** @type {any} */ ({ sections: [section], sectionById: { basics: section },
    concepts: { 'basics.hello': concept }, conceptsByGroup: { basics: [concept] } });
  const text = serialize(CSV_HEADER, [{ concept_id: 'basics.hello', section_id: 'basics', template: 'entry',
    include: 'no', target_text: 'Buenas', gloss: 'Hello', importance: '1' }]);
  const imported = importSheetCsv(text, corpus, { overrides: {}, extras: [] });
  const spec = /** @type {any} */ ({ target: 'es', source: 'en', priority: 0, romanization: '',
    selection: { sections: {}, items: { 'basics.hello': true } } });
  assert.equal(itemIncluded(spec, imported.edits, 'basics.hello', 'basics'), false);
  const edits = setItemInclusion(imported.edits, { 'basics.hello': true });
  assert.equal(imported.edits.overrides['basics.hello'].include, false, 'do not mutate the stored snapshot');
  const blocks = buildBlocks({ corpus, spec, edits, respell: {},
    targetRows: { 'basics.hello': { text: 'Hola' } }, sourceRows: { 'basics.hello': { text: 'Hello' } } });
  assert.equal(itemIncluded(spec, edits, 'basics.hello', 'basics'), true);
  assert.equal(blocks.flatMap((b) => b.rows ?? [])[0].values.script, 'Buenas');
});

test('an unchanged CSV keeps merged concepts independent and preserves unlisted fields', () => {
  const section = { section_id: 'basics', group: 'basics', color_role: 'comm', default_level: '1' };
  const concepts = ['hello', 'morning'].map(concept_id => ({
    concept_id, section_id: 'basics', default_template: 'entry', importance: '1',
  }));
  const corpus = /** @type {any} */ ({ sections: [section], conceptsByGroup: { basics: concepts },
    concepts: Object.fromEntries(concepts.map(c => [c.concept_id, c])) });
  const spec = /** @type {any} */ ({ target: 'es', source: 'en', priority: 0, romanization: '',
    selection: { sections: {}, items: {} } });
  const edits = { overrides: { hello: { values: { literal: 'Custom literal' }, include: true } }, extras: [] };
  /** @param {import('../core/pack.js').SheetEdits} edits */
  const build = edits => buildBlocks({ corpus, spec, edits, respell: {},
    targetRows: { hello: { text: 'Buenos días' }, morning: { text: 'Buenos días' } },
    sourceRows: { hello: { text: 'Hello' }, morning: { text: 'Good morning' } } });
  const blocks = build(edits);
  const records = sheetCsvRecords({ corpus, blocks, spec, edits });
  assert.deepEqual(records.map(row => row.gloss), ['Hello', 'Good morning']);
  const restored = importSheetCsv(serialize(CSV_HEADER, records), corpus, edits);
  assert.deepEqual(restored.problems, []);
  assert.deepEqual(build(restored.edits), blocks);
  spec.selection.items.morning = false;
  assert.deepEqual(build(restored.edits), build(edits));
  assert.equal(build(restored.edits).flatMap(block => block.rows ?? [])[0].values.gloss, 'Hello');
});

test('exporting an included note retains its prose even with no text override', () => {
  const section = { section_id: 'numbers', group: 'numbers' };
  const concept = { concept_id: 'note', section_id: 'numbers', default_template: 'note' };
  const corpus = /** @type {any} */ ({ sections: [section], conceptsByGroup: { numbers: [concept] },
    concepts: { note: concept } });
  const edits = { overrides: { note: { include: true, values: {} } }, extras: [] };
  const blocks = [{ kind: /** @type {const} */ ('note'), conceptId: 'note', sectionId: 'numbers',
    text: 'Classifier notes', colorRole: 'comm', stretch: 0 }];
  const records = sheetCsvRecords({ corpus, edits, blocks, spec: /** @type {any} */ ({}) });
  const restored = importSheetCsv(serialize(CSV_HEADER, records), corpus, edits);
  assert.deepEqual(restored.problems, []);
  assert.equal(restored.edits.overrides.note.include, true);
  assert.equal(restored.edits.overrides.note.values?.gloss, blocks[0].text);
});

test('editing the shown columns keeps corrections in hidden ones', () => {
  // The row editors offer only the columns on view, so an IPA fix made while IPA was
  // shown must survive the next edit made with IPA hidden.
  const held = { overrides: { 'basics.hello': { values: { script: 'Hola', ipa: 'ˈo.la' }, include: false } }, extras: [] };
  const edits = editOverride(held, 'basics.hello', { script: '¡Hola!', gloss: 'Hi' });
  assert.deepEqual(edits.overrides['basics.hello'], { values: { script: '¡Hola!', ipa: 'ˈo.la', gloss: 'Hi' }, include: false });
  assert.deepEqual(held.overrides['basics.hello'].values, { script: 'Hola', ipa: 'ˈo.la' }, 'do not mutate the stored snapshot');
  assert.deepEqual(editOverride(edits, 'basics.bye', { script: 'Adiós' }).overrides['basics.bye'],
    { values: { script: 'Adiós' }, include: true });
});

test('custom CSV inclusion follows item and section selection and preserves current text', () => {
  const id = 'custom.one';
  const corpus = /** @type {any} */ ({ sections: [], concepts: {}, sectionById: { basics: {} } });
  const edits = { extras: [{ conceptId: id, sectionId: 'basics', template: 'entry', weight: 1,
    values: { script: 'Hola', gloss: 'Hello' } }],
  overrides: { [id]: { include: true, values: { script: 'Buenas', gloss: 'Hi' } } } };
  const spec = /** @type {any} */ ({ target: 'es', source: 'en', selection: { sections: {}, items: {} } });
  const records = () => sheetCsvRecords({ corpus, spec, edits, blocks: [] });
  assert.equal(records()[0].include, 'yes');
  spec.selection.items[id] = false;
  assert.equal(records()[0].include, 'no');
  spec.selection.items[id] = true;
  spec.selection.sections.basics = false;
  const off = records();
  assert.equal(off[0].include, 'no');
  assert.equal(off[0].target_text, 'Buenas');
  const roundTrip = importSheetCsv(serialize(CSV_HEADER, off), corpus, edits);
  assert.equal(roundTrip.edits.overrides[id].include, false);
  assert.equal(roundTrip.edits.extras[0].values.script, 'Buenas');
});

test('every SVG string attribute stays inside its quoted value', () => {
  const attack = '#000000"/><image href="x" onerror="globalThis.injected=1"/>';
  const face = {
    rects: [{ x: 0, y: 0, w: 1, h: 1, fill: attack }], paths: [], hits: [],
    icons: [{ x: 0, y: 0, size: 1, name: 'x', fill: attack }],
    runs: [{ x: 0, y: 0, size: 1, text: '<hello>', fontId: 'f', fill: attack,
      bold: false, italic: false, dir: /** @type {const} */ ('ltr') }],
  };
  const svg = faceToSvg(face, /** @type {any} */ ({ pageW: 10, pageH: 10 }), {
    background: attack, faces: { f: { family: attack, weight: 400, italic: false, stack: 'latin' } },
    icons: { viewBox: 24, strokeWidth: 1, linecap: attack, linejoin: attack, paths: { x: [attack] } },
  });
  assert(!svg.includes('<image'));
  assert(!svg.includes('onerror="'));
  assert(svg.includes('&lt;hello&gt;'));
  assert(svg.includes('&quot;/&gt;&lt;image'));
});
